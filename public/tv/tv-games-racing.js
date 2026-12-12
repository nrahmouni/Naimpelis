// ===================================================================
// SMART TV 3D CAR RACING + MOBILE PHONE GYROSCOPE SYNC (STRICT ES5)
// Connects window.RiffanRacing3D WebGL engine with /volante?room=CODE
// Includes dynamic script retry + built-in ES5 OutRun 2.5D fallback
// ===================================================================
var tvRacingWs = null;
var tvRacingRoomId = '';
var tvRacingTelemetryPushAt = 0;
var tvRacingHasController = false;
var tvRacingFinished = false;
var tvRacingEngineHandle = null;
var tvRacingUsingFallback = false;
var tvRacingContextLostTimer = null;
var tvRacingLobby = null;
var tvRacingReconnectTimer = null;
var tvRacingBootTimer = null;
var tvRacingNitroTimer = null;
var TV_RACING_CAR_KEY = 'naim_tv_racing_car_v1';
var TV_RACING_GAS_KEY = 'naim_tv_racing_autogas_v1';
var TV_RACING_CARS_FALLBACK = [
  { id: 'ferrari', name: 'Scuderia F400 GT', cssColor: '#7c3aed' },
  { id: 'hypercar', name: 'Apex Hyperion V12', cssColor: '#e11d48' },
  { id: 'endurance', name: 'LeMans Prototype 9X', cssColor: '#0284c7' },
  { id: 'rally', name: 'Urbano RS Turbo', cssColor: '#10b981' },
  { id: 'wedge', name: 'Cyber Wedge 88', cssColor: '#f59e0b' },
  { id: 'streamliner', name: 'Silver Arrow GP', cssColor: '#6366f1' }
];
var tvRacingRemoteKeys = { left: false, right: false, up: false, down: false, nitro: false, handbrake: false };

function getTvRacingPublicOrigin() {
  if (typeof window.__RIFFAN_API_ORIGIN__ === 'string' && window.__RIFFAN_API_ORIGIN__.indexOf('http') === 0) {
    return window.__RIFFAN_API_ORIGIN__.replace(/\/+$/, '');
  }
  return window.location.origin || ('https://' + (window.location.host || 'localhost'));
}

function getTvRacingWsUrl() {
  var origin = getTvRacingPublicOrigin();
  if (origin.indexOf('https://') === 0) return 'wss://' + origin.slice(8) + '/ws';
  if (origin.indexOf('http://') === 0) return 'ws://' + origin.slice(7) + '/ws';
  return (window.location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + window.location.host + '/ws';
}

function unmountActiveRacingEngine() {
  if (tvRacingEngineHandle && tvRacingEngineHandle.destroy) {
    try { tvRacingEngineHandle.destroy(); } catch (e0) {}
    tvRacingEngineHandle = null;
  }
  if (window.RiffanRacing3D && window.RiffanRacing3D.unmount) {
    try { window.RiffanRacing3D.unmount(); } catch (e1) {}
  }
  tvRacingUsingFallback = false;
}

function closeTvRacingGame() {
  if (tvRacingLobby) { tvRacingLobby.destroy(); tvRacingLobby = null; }
  if (tvRacingReconnectTimer) { clearTimeout(tvRacingReconnectTimer); tvRacingReconnectTimer = null; }
  if (tvRacingBootTimer) { clearTimeout(tvRacingBootTimer); tvRacingBootTimer = null; }
  if (tvRacingNitroTimer) { clearTimeout(tvRacingNitroTimer); tvRacingNitroTimer = null; }
  window.__tvRaceSyncFromRemote = null;
  if (tvRacingContextLostTimer) { clearTimeout(tvRacingContextLostTimer); tvRacingContextLostTimer = null; }
  unmountActiveRacingEngine();
  if (tvRacingWs) {
    tvRacingWs.onclose = null;
    try { tvRacingWs.close(); } catch (e2) {}
    tvRacingWs = null;
  }
  tvRacingRemoteKeys = { left: false, right: false, up: false, down: false, nitro: false, handbrake: false };
  tvRacingHasController = false;
  tvRacingFinished = false;
  tvRacingRoomId = '';
}
window.closeTvRacingGame = closeTvRacingGame;

function formatLapClockMs(ms) {
  var total = Math.max(0, Math.floor(ms || 0));
  var mins = Math.floor(total / 60000), secs = Math.floor((total % 60000) / 1000), tenths = Math.floor((total % 1000) / 100);
  return (mins < 10 ? '0' + mins : String(mins)) + ':' + (secs < 10 ? '0' + secs : String(secs)) + '.' + tenths;
}

// Pure ES5 60FPS Pseudo-3D OutRun GP Fallback for Smart TVs without WebGL/ES2015
function mountEs5RacingFallback(stageEl, opts, initial) {
  initial = initial || {};
  var autoGas = initial.initialAutoGas !== false;
  var selectedCar = initial.initialCarId || 'ferrari';
  stageEl.innerHTML = '';
  var canvas = document.createElement('canvas');
  canvas.width = 960; canvas.height = 540;
  canvas.style.width = '100%'; canvas.style.height = '100%';
  canvas.style.display = 'block'; canvas.style.objectFit = 'contain';
  stageEl.appendChild(canvas);
  var ctx = canvas.getContext('2d');
  if (!ctx) { stageEl.innerHTML = '<div class="tv-race-loading">Este televisor no ofrece un motor gráfico compatible.</div>'; throw new Error('Canvas 2D unavailable'); }
  var W = 960, H = 540, horizonY = 216, totalLaps = 3, lapLen = 1400;
  function resizeCanvas() {
    var w = stageEl.clientWidth || 960, h = stageEl.clientHeight || 540;
    var scale = Math.min(1, 960 / w, 540 / h);
    W = Math.max(1, Math.round(w * scale)); H = Math.max(1, Math.round(h * scale));
    canvas.width = W; canvas.height = H; horizonY = Math.round(H * 0.39);
  }
  resizeCanvas(); window.addEventListener('resize', resizeCanvas);
  var destroyed = false, rafId = 0, camModeIdx = 0;
  var keyState = { left: false, right: false, up: false, down: false, nitro: false, handbrake: false };
  var gyroState = { steer: 0, throttle: 0, brake: 0, nitro: false, handbrake: false, expiresAt: 0 };
  var p2GyroState = { steer: 0, throttle: 0, brake: 0, nitro: false, handbrake: false, expiresAt: 0 };
  var car = {
    x: 0, z: 0, speed: 0, lap: 1, nitroPct: 100,
    raceStartAt: Date.now() + 2200, lapStartAt: 0, bestLapMs: 0, finished: false,
    rivals: [
      { z: 65, x: -0.45, spd: 122, color: '#ef4444', trim: '#fecaca' },
      { z: 125, x: 0.45, spd: 118, color: '#22d3ee', trim: '#cffafe' },
      { z: 185, x: -0.15, spd: 114, color: '#facc15', trim: '#fef08a' }
    ]
  };

  function resetRace() {
    car.x = 0; car.z = 0; car.speed = 0; car.lap = 1; car.nitroPct = 100;
    car.raceStartAt = Date.now() + 2000; car.lapStartAt = 0; car.bestLapMs = 0; car.finished = false;
    car.rivals[0].z = 65; car.rivals[1].z = 125; car.rivals[2].z = 185;
  }
  function roadCurveAt(zPos) {
    return Math.sin(zPos * 0.0085) * 0.9 + Math.cos(zPos * 0.0042) * 0.55;
  }
  function drawFallbackCar(x, y, sc, bodyCol, trimCol, tiltRad, nitroOn) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc); ctx.rotate(tiltRad);
    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    ctx.beginPath(); ctx.save(); ctx.translate(0, 14); ctx.scale(56, 14); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.restore(); ctx.fill();
    ctx.fillStyle = '#090d16'; ctx.fillRect(-52, -8, 16, 23); ctx.fillRect(36, -8, 16, 23);
    var grad = ctx.createLinearGradient(0, -24, 0, 12);
    grad.addColorStop(0, trimCol); grad.addColorStop(0.28, bodyCol); grad.addColorStop(1, '#0b1020');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(-44, 10); ctx.lineTo(-36, -14); ctx.lineTo(-24, -24); ctx.lineTo(24, -24); ctx.lineTo(36, -14); ctx.lineTo(44, 10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = trimCol; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#0b1325';
    ctx.beginPath(); ctx.moveTo(-22, -10); ctx.lineTo(-15, -24); ctx.lineTo(15, -24); ctx.lineTo(22, -10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0f172a'; ctx.fillRect(-44, -28, 88, 6);
    ctx.fillStyle = trimCol; ctx.fillRect(-44, -28, 88, 2);
    ctx.fillStyle = '#ff1e56'; ctx.fillRect(-34, -3, 68, 5);
    ctx.fillStyle = '#ffe4e6'; ctx.fillRect(-26, -1.5, 52, 2);
    ctx.fillStyle = '#090d16'; ctx.fillRect(-24, 5, 48, 6);
    if (nitroOn) {
      if (typeof window.drawTvGlowLight === 'function') window.drawTvGlowLight(ctx, 0, 14, 38, '34,211,238', 0.72);
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath(); ctx.arc(-15, 14, 7 + Math.random() * 5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(15, 14, 7 + Math.random() * 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(-15, 11, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(15, 11, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  var lastTs = Date.now();
  function loop() {
    rafId = 0;
    if (destroyed) return;
    var now = Date.now();
    var dt = Math.min(0.05, Math.max(0.008, (now - lastTs) / 1000));
    lastTs = now;
    var countingDown = now < car.raceStartAt;
    var countdownSec = countingDown ? Math.ceil((car.raceStartAt - now) / 1000) : 0;
    if (!countingDown && car.lapStartAt === 0) car.lapStartAt = now;

    var useGyro = now < gyroState.expiresAt;
    var steerIn = useGyro ? gyroState.steer : ((keyState.right ? 1 : 0) - (keyState.left ? 1 : 0));
    var gasIn = useGyro ? Math.max(gyroState.throttle, keyState.up ? 1 : 0) : (keyState.up ? 1 : (autoGas ? 0.72 : 0));
    var brakeIn = useGyro ? Math.max(gyroState.brake, keyState.down ? 1 : 0) : (keyState.down ? 1 : 0);
    var nitroIn = (useGyro && gyroState.nitro) || keyState.nitro;
    var driftIn = (useGyro && gyroState.handbrake) || keyState.handbrake;
    if (countingDown || car.finished) { gasIn = 0; brakeIn = 0.6; nitroIn = false; }

    var nitroActive = nitroIn && car.nitroPct > 4 && car.speed > 20;
    car.nitroPct = nitroActive ? Math.max(0, car.nitroPct - dt * 28) : Math.min(100, car.nitroPct + dt * 9);
    var maxSpd = nitroActive ? 195 : 152;
    if (brakeIn > 0.05) car.speed -= 160 * brakeIn * dt;
    else if (gasIn > 0.05) car.speed += (nitroActive ? 145 : 92) * gasIn * dt;
    else car.speed -= 34 * dt;
    car.speed = Math.max(0, Math.min(maxSpd, car.speed));

    var curve = roadCurveAt(car.z), speedFactor = car.speed / 150;
    car.x += steerIn * dt * (driftIn ? 2.55 : 1.95) * (0.35 + speedFactor * 0.75) - curve * speedFactor * dt * 0.72;
    var offroad = Math.abs(car.x) > 1.05;
    if (offroad && car.speed > 78) car.speed -= 75 * dt;
    car.x = Math.max(-1.45, Math.min(1.45, car.x));
    car.z += car.speed * dt;
    var collisionImpact = 0;

    for (var ri = 0; ri < car.rivals.length; ri++) {
      var rv = car.rivals[ri];
      if (!countingDown) {
        if (ri === 0 && now < p2GyroState.expiresAt) {
          var p2TargetSpd = p2GyroState.throttle > 0.05 ? (p2GyroState.nitro ? 185 : 148) : (p2GyroState.brake > 0.05 ? 45 : 88);
          rv.spd += (p2TargetSpd - rv.spd) * Math.min(1, dt * 4);
          rv.x = Math.max(-1.35, Math.min(1.35, rv.x + p2GyroState.steer * dt * 1.4));
        }
        rv.z += rv.spd * dt;
      }
      if (Math.abs(rv.z - car.z) < 8 && Math.abs(rv.x - car.x) < 0.34) {
        collisionImpact = 0.7; car.speed *= 0.74; car.x += car.x >= rv.x ? 0.25 : -0.25;
      }
    }

    var curLap = Math.floor(car.z / lapLen) + 1;
    if (curLap > car.lap && !car.finished) {
      var lapElapsed = now - car.lapStartAt;
      if (car.bestLapMs === 0 || lapElapsed < car.bestLapMs) car.bestLapMs = lapElapsed;
      car.lapStartAt = now; car.lap = curLap;
      if (car.lap > totalLaps) { car.lap = totalLaps; car.finished = true; }
    }
    var myPos = 1;
    for (var pi = 0; pi < car.rivals.length; pi++) { if (car.rivals[pi].z > car.z) myPos += 1; }

    var sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#060b19'); sky.addColorStop(0.65, '#12233f'); sky.addColorStop(1, '#344c70');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizonY);
    // Deterministic illuminated skyline; no textures or shader dependencies on legacy TVs.
    for (var si = 0; si < 22; si++) {
      var bx = ((si * 71 - curve * 65) % (W + 100) + W + 100) % (W + 100) - 50;
      var bh = 35 + ((si * 47) % 115), bw = 35 + ((si * 13) % 30);
      ctx.fillStyle = si % 2 ? '#18243a' : '#101a2d'; ctx.fillRect(bx, horizonY - bh, bw, bh);
      ctx.fillStyle = '#283951'; ctx.fillRect(bx + bw - 5, horizonY - bh, 5, bh);
      for (var wy = horizonY - bh + 7; wy < horizonY - 5; wy += 10) for (var wx = bx + 5; wx < bx + bw - 7; wx += 10) {
        if ((si + wx + wy) % 4 < 2) { ctx.fillStyle = (si + wy) % 3 === 0 ? '#f0d99c' : '#91c4df'; ctx.fillRect(wx, wy, 4, 5); }
      }
    }
    var strips = 58, totalH = H - horizonY;
    for (var i = 0; i < strips; i++) {
      var p1 = i / strips, p2 = (i + 1) / strips, y1 = horizonY + p1 * totalH, y2 = horizonY + p2 * totalH;
      var depth = 0.08 + Math.pow(p1, 1.35) * 0.92, worldZ = car.z + (1 - p1) * 42, band = Math.floor(worldZ * 0.48) % 2 === 0;
      var cx = W / 2 - car.x * depth * W * 0.302 + roadCurveAt(car.z + (1 - p1) * 28) * Math.pow(1 - p1, 1.8) * W * 0.188;
      var rw = (26 + depth * 410) * W / 960, curbW = Math.max(2, rw * 0.065), sh = Math.ceil(y2 - y1 + 1);
      ctx.fillStyle = band ? '#283546' : '#222d3b'; ctx.fillRect(0, y1, W, sh);
      ctx.fillStyle = '#64748b'; ctx.fillRect(cx - rw - curbW * 3, y1, rw * 2 + curbW * 6, sh);
      ctx.fillStyle = band ? '#ed645c' : '#e5e7eb'; ctx.fillRect(cx - rw - curbW, y1, rw * 2 + curbW * 2, sh);
      ctx.fillStyle = band ? '#333b48' : '#303743'; ctx.fillRect(cx - rw, y1, rw * 2, sh);
      if (band) {
        var lw = Math.max(1, depth * 5);
        ctx.fillStyle = '#f1d571'; ctx.fillRect(cx - lw / 2, y1, lw, sh);
        ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fillRect(cx - rw + curbW, y1, lw, sh); ctx.fillRect(cx + rw - curbW - lw, y1, lw, sh);
      }
    }

    for (var di = 0; di < car.rivals.length; di++) {
      var rCar = car.rivals[di], relZ = rCar.z - car.z;
      if (relZ > 1 && relZ < 42) {
        var norm = 1 - relZ / 42, ry = horizonY + Math.pow(norm, 1.25) * totalH, dep = 0.08 + Math.pow(norm, 1.35) * 0.92;
        var rx = W / 2 + (rCar.x - car.x) * dep * W * 0.302 + roadCurveAt(rCar.z) * Math.pow(1 - norm, 1.8) * W * 0.188;
        drawFallbackCar(rx, ry, 0.2 + dep * 1.15, rCar.color, rCar.trim, 0, false);
      }
    }

    var playerY = camModeIdx === 1 ? H - 36 : camModeIdx === 2 ? H - 56 : H - 72;
    var body = '#7c3aed'; for (var ci = 0; ci < TV_RACING_CARS_FALLBACK.length; ci++) if (TV_RACING_CARS_FALLBACK[ci].id === selectedCar) body = TV_RACING_CARS_FALLBACK[ci].cssColor;
    drawFallbackCar(W / 2, playerY, (camModeIdx === 1 ? 1.35 : 1.12) * Math.min(W / 960, H / 540), body, '#e2e8f0', steerIn * 0.14, nitroActive);
    if (typeof window.drawTvSpeedlines === 'function' && (nitroActive || car.speed > 105)) {
      window.drawTvSpeedlines(ctx, W, H, nitroActive ? 0.92 : (car.speed - 105) / 110, now * 0.001, nitroActive ? '#22D3EE' : '#38BDF8');
    }
    if (countingDown && countdownSec > 0) {
      ctx.fillStyle = 'rgba(5, 8, 18, 0.72)'; ctx.fillRect(W / 2 - 90, 96, 180, 90);
      ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = countdownSec === 1 ? '#4ade80' : '#facc15'; ctx.fillText(String(countdownSec), W / 2, 160);
    }
    if (opts && opts.onTelemetry) {
      var kmh = Math.round(car.speed * 1.75);
      opts.onTelemetry({
        speedKmh: kmh, rpmPct: Math.min(98, Math.max(12, Math.round((kmh % 65) * 1.45 + 15))),
        gear: Math.max(1, Math.min(6, 1 + Math.floor(kmh / 52))), lap: car.lap, totalLaps: totalLaps,
        position: myPos, totalCars: 4, nitroPct: Math.round(car.nitroPct), collisionImpact: collisionImpact,
        carId: selectedCar, autoGas: autoGas, offroad: offroad, raceState: car.finished ? 'finished' : countingDown ? 'countdown' : 'racing',
        lapTimeMs: car.lapStartAt > 0 ? now - car.lapStartAt : 0, bestLapMs: car.bestLapMs
      });
    }
    if (car.finished) {
      if (opts && opts.onFinish) opts.onFinish({ position: myPos, totalTimeMs: Math.max(1000, now - car.raceStartAt), bestLapMs: car.bestLapMs });
      return;
    }
    rafId = requestAnimationFrame(loop);
  }

  rafId = requestAnimationFrame(loop);
  return {
    setGyroInput: function (inp, ttlMs, playerSlot) {
      var target = (playerSlot || inp.playerSlot || 1) === 2 ? p2GyroState : gyroState;
      target.steer = inp.steer || 0; target.throttle = inp.throttle || 0; target.brake = inp.brake || 0;
      target.nitro = Boolean(inp.nitro); target.handbrake = Boolean(inp.handbrake);
      target.expiresAt = Date.now() + (ttlMs || 900);
    },
    setRemoteKey: function (k) {
      keyState.left = Boolean(k.left); keyState.right = Boolean(k.right);
      keyState.up = Boolean(k.up); keyState.down = Boolean(k.down);
      keyState.nitro = Boolean(k.nitro); keyState.handbrake = Boolean(k.handbrake);
    },
    setAutoGas: function (enabled) { autoGas = Boolean(enabled); },
    setPlayerCar: function (id) { selectedCar = id; },
    cycleCamera: function () { camModeIdx = (camModeIdx + 1) % 3; },
    triggerHorn: function () { if (typeof playTvGameBeep === 'function') playTvGameBeep(390, 0.14, 'sawtooth', 0.08); },
    resetRace: function () { resetRace(); if (!rafId && !destroyed) rafId = requestAnimationFrame(loop); },
    destroy: function () { destroyed = true; if (rafId) cancelAnimationFrame(rafId); window.removeEventListener('resize', resizeCanvas); stageEl.innerHTML = ''; }
  };
}

function connectTvRacingGyroWs(roomId, statusBadgeEl, lobby) {
  if (!window.WebSocket) return;
  try {
    var ws = new WebSocket(getTvRacingWsUrl());
    tvRacingWs = ws;
    ws.onopen = function () {
      if (tvRacingWs !== ws) return;
      ws.send(JSON.stringify({ type: 'JOIN_ROOM', payload: { roomId: roomId, roomName: 'Nitro GP 3D', user: { id: 'tv-race-' + roomId, name: 'Smart TV 3D', avatar: '🏎️', color: '#7C3AED', isHost: true } } }));
      ws.send(JSON.stringify({ type: 'GYRO_CONTROLLER_JOIN', payload: { roomId: roomId, role: 'display', deviceName: isTizenDevice ? 'Samsung Tizen 3D' : 'Smart TV 3D', gameId: 'racing3d' } }));
    };
    ws.onmessage = function (ev) {
      if (tvRacingWs !== ws) return;
      try {
        var msg = JSON.parse(ev.data);
        if (msg.type === 'GYRO_PEER_STATUS' && msg.payload) {
          tvRacingHasController = Boolean(msg.payload.hasController);
          var cList = msg.payload.controllers || [];
          if (lobby) lobby.onStatus(cList);
          var hasP2 = cList.length >= 2;
          for (var ci = 0; ci < cList.length; ci++) { if (cList[ci] && cList[ci].slot === 2) hasP2 = true; }
          if (window.RiffanRacing3D && window.RiffanRacing3D.setPlayer2Connected) window.RiffanRacing3D.setPlayer2Connected(hasP2);
          if (statusBadgeEl) {
            if (tvRacingHasController) {
              var dev = cList[0] && cList[0].deviceName ? cList[0].deviceName : 'Móvil';
              statusBadgeEl.className = 'tv-game-hud-pill accent-green';
              statusBadgeEl.textContent = hasP2 ? '📱 ' + cList.length + ' móviles conectados' : '📱 Volante conectado (' + dev + ')';
            } else {
              statusBadgeEl.className = 'tv-game-hud-pill accent-purple';
              statusBadgeEl.textContent = '📱 Esperando Móviles (J1 / J2)';
            }
          }
        } else if (msg.type === 'GYRO_INPUT_RELAY' && msg.payload) {
          var inp = msg.payload, pSlot = inp.playerSlot === 2 ? 2 : 1;
          var parsedInp = {
            playerSlot: pSlot, steer: typeof inp.steer === 'number' ? inp.steer : 0,
            throttle: typeof inp.throttle === 'number' ? inp.throttle : 0, brake: typeof inp.brake === 'number' ? inp.brake : 0,
            nitro: Boolean(inp.nitro), handbrake: Boolean(inp.handbrake), cameraCycle: Boolean(inp.cameraCycle),
            horn: Boolean(inp.horn), carSelect: inp.carSelect, autoGasToggle: Boolean(inp.autoGasToggle)
          };
          if (tvRacingEngineHandle && tvRacingEngineHandle.setGyroInput) tvRacingEngineHandle.setGyroInput(parsedInp, 900, pSlot);
          else if (window.RiffanRacing3D && window.RiffanRacing3D.setGyroInput) window.RiffanRacing3D.setGyroInput(parsedInp, 900, pSlot);
          if (pSlot === 1 && typeof window.__tvRaceSyncFromRemote === 'function') window.__tvRaceSyncFromRemote(inp.carSelect, Boolean(inp.autoGasToggle));
          if (pSlot === 1 && inp.cameraCycle) {
            if (tvRacingEngineHandle && tvRacingEngineHandle.cycleCamera) tvRacingEngineHandle.cycleCamera();
            else if (window.RiffanRacing3D && window.RiffanRacing3D.cycleCamera) window.RiffanRacing3D.cycleCamera();
          }
          if (inp.horn) {
            if (tvRacingEngineHandle && tvRacingEngineHandle.triggerHorn) tvRacingEngineHandle.triggerHorn();
            else if (window.RiffanRacing3D && window.RiffanRacing3D.triggerHorn) window.RiffanRacing3D.triggerHorn();
          }
        }
      } catch (e) {}
    };
    ws.onclose = function () {
      if (tvRacingWs === ws && TV_GAME_ACTIVE === 'racing3d') {
        tvRacingReconnectTimer = setTimeout(function () { tvRacingReconnectTimer = null; if (TV_GAME_ACTIVE === 'racing3d' && tvRacingWs === ws) connectTvRacingGyroWs(roomId, statusBadgeEl, lobby); }, 2500);
      }
    };
  } catch (e) {}
}

function startTvRacingGame(scr) {
  var raceRoom = (typeof currentRoomId === 'string' && currentRoomId)
    ? currentRoomId
    : ('race-' + (typeof pairingCode === 'string' && pairingCode ? pairingCode : ('tv' + Math.floor(1000 + Math.random() * 9000))));
  tvRacingRoomId = raceRoom; tvRacingFinished = false; tvRacingHasController = false; tvRacingUsingFallback = false;

  scr.innerHTML =
    '<div class="tv-game-topbar"><div class="tv-game-top-left">' +
    '<button type="button" id="btn-game-back" class="tv-btn" tabindex="0">Volver (Return)</button>' +
    '<div class="tv-game-top-title">Nitro GP <span id="race-engine-mode" class="tv-race-engine-mode">Iniciando</span></div></div><div class="tv-game-top-right">' +
    '<div class="tv-game-hud-pill accent-purple" id="race-gyro-pill">📱 Esperando Móviles</div>' +
    '<button type="button" id="btn-race-garage" class="tv-btn" tabindex="0">🚗 Garaje (G)</button>' +
    '<button type="button" id="btn-race-autogas" class="tv-btn" tabindex="0">⚡ Auto-Gas: ON</button>' +
    '<button type="button" id="btn-race-cam" class="tv-btn" tabindex="0">Cámara</button>' +
    '<button type="button" id="btn-race-restart" class="tv-btn" tabindex="0">Reiniciar</button>' +
    '</div></div><div class="tv-game-arena" id="race-arena">' +
    '<div id="tv-racing-stage" class="tv-racing-stage"></div><div id="race-garage-bar" class="tv-race-garage-bar"></div>' +
    '<div class="tv-racing-telemetry-bar">' +
    '<div class="tv-racing-stat"><div class="tv-racing-stat-lbl">VELOCIDAD</div><div class="tv-racing-stat-val" id="race-hud-kmh">0 KM/H</div></div>' +
    '<div class="tv-racing-stat"><div class="tv-racing-stat-lbl">MARCHA</div><div class="tv-racing-stat-val" id="race-hud-gear">1</div></div>' +
    '<div class="tv-racing-stat"><div class="tv-racing-stat-lbl">VUELTA</div><div class="tv-racing-stat-val" id="race-hud-lap">1/3</div></div>' +
    '<div class="tv-racing-stat"><div class="tv-racing-stat-lbl">POS</div><div class="tv-racing-stat-val" id="race-hud-pos">4/4</div></div>' +
    '<div class="tv-racing-stat" style="margin-right:0;"><div class="tv-racing-stat-lbl">NITRO</div><div class="tv-racing-stat-val" id="race-hud-nitro">100%</div></div>' +
    '</div><div class="tv-game-finish-overlay" id="race-finish-ov"><div class="tv-game-finish-card">' +
    '<div class="tv-game-finish-title" id="race-fin-title">🏁 ¡META ALCANZADA!</div><div class="tv-game-finish-sub" id="race-fin-sub">Posición final</div>' +
    '<div class="tv-game-finish-btns"><button type="button" id="btn-race-replay" class="tv-btn-primary" tabindex="0">Correr otra vez (OK)</button>' +
    '<button type="button" id="btn-race-exit" class="tv-btn" tabindex="0">Salir al Menú</button></div></div></div></div>' +
    '<div class="tv-game-controls-hint"><span>Mando TV: ◀ ▶ Girar · ▲ Gas / ▼ Freno · OK Nitro · INFO/M Menú · G Garaje</span>' +
    '<span>Móvil: Escanea el QR para volante giroscópico 3D (1P / 2P)</span></div>';

  var selectedCarId = 'ferrari', tvRemoteAutoGas = true, garageOpen = false;
  var raceToken = TV_GAME_OPEN_TOKEN;
  try {
    var savedCar = localStorage.getItem(TV_RACING_CAR_KEY);
    if (savedCar) selectedCarId = savedCar;
    if (localStorage.getItem(TV_RACING_GAS_KEY) === '0') tvRemoteAutoGas = false;
  } catch (eLs) {}

  function getCarList() {
    return (window.RiffanRacing3D && window.RiffanRacing3D.carCatalog && window.RiffanRacing3D.carCatalog.length)
      ? window.RiffanRacing3D.carCatalog : TV_RACING_CARS_FALLBACK;
  }
  function updateGasBtn() {
    var gb = document.getElementById('btn-race-autogas');
    if (gb) gb.textContent = tvRemoteAutoGas ? '⚡ Auto-Gas: ON' : '⚡ Auto-Gas: OFF';
  }
  function selectCar(carId) {
    selectedCarId = carId || 'ferrari';
    try { localStorage.setItem(TV_RACING_CAR_KEY, selectedCarId); } catch (eS) {}
    if (tvRacingEngineHandle && tvRacingEngineHandle.setPlayerCar) tvRacingEngineHandle.setPlayerCar(selectedCarId);
    else if (window.RiffanRacing3D && window.RiffanRacing3D.setPlayerCar) window.RiffanRacing3D.setPlayerCar(selectedCarId);
    renderGarageBar();
  }
  function cycleCarStep(dir) {
    var list = getCarList(), idx = 0;
    for (var i = 0; i < list.length; i++) { if (list[i].id === selectedCarId) { idx = i; break; } }
    selectCar(list[(idx + dir + list.length) % list.length].id);
  }
  function renderGarageBar() {
    var bar = document.getElementById('race-garage-bar');
    if (!bar) return;
    bar.style.display = garageOpen ? 'flex' : 'none';
    if (!garageOpen) return;
    var list = getCarList();
    bar.innerHTML = '<span class="tv-race-garage-title">🚗 GARAJE (◀ ▶ elegir · OK cerrar):</span>';
    for (var i = 0; i < list.length; i++) {
      (function (c) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'tv-race-car-pill' + (c.id === selectedCarId ? ' active' : '');
        b.innerHTML = '<span class="tv-race-car-dot" style="background:' + (c.cssColor || '#7c3aed') + '"></span><span>' + c.name + '</span>';
        b.onclick = function () { selectCar(c.id); };
        bar.appendChild(b);
      })(list[i]);
    }
  }
  window.__tvRaceSyncFromRemote = function (carSelect, autoGasToggle) {
    if (carSelect === 'next') cycleCarStep(1);
    else if (carSelect === 'prev') cycleCarStep(-1);
    else if (typeof carSelect === 'string' && carSelect) selectCar(carSelect);
    if (autoGasToggle) {
      tvRemoteAutoGas = !tvRemoteAutoGas;
      try { localStorage.setItem(TV_RACING_GAS_KEY, tvRemoteAutoGas ? '1' : '0'); } catch (eG) {}
      updateGasBtn();
    }
  };
  updateGasBtn();
  function syncRemoteKeys() {
    if (tvRacingEngineHandle && tvRacingEngineHandle.setRemoteKey) tvRacingEngineHandle.setRemoteKey(tvRacingRemoteKeys);
    else if (window.RiffanRacing3D && window.RiffanRacing3D.setRemoteKey) window.RiffanRacing3D.setRemoteKey(tvRacingRemoteKeys);
  }
  function focusRaceArena() {
    var ar = document.getElementById('race-arena');
    if (ar) { ar.tabIndex = -1; try { ar.focus(); } catch (e) {} }
  }
  document.getElementById('btn-game-back').onclick = closeTvGame;
  document.getElementById('btn-race-exit').onclick = closeTvGame;
  document.getElementById('btn-race-garage').onclick = function () { garageOpen = !garageOpen; renderGarageBar(); focusRaceArena(); };
  document.getElementById('btn-race-autogas').onclick = function () {
    tvRemoteAutoGas = !tvRemoteAutoGas;
    try { localStorage.setItem(TV_RACING_GAS_KEY, tvRemoteAutoGas ? '1' : '0'); } catch (eG) {}
    if (tvRacingEngineHandle && tvRacingEngineHandle.setAutoGas) tvRacingEngineHandle.setAutoGas(tvRemoteAutoGas);
    else if (window.RiffanRacing3D && window.RiffanRacing3D.setAutoGas) window.RiffanRacing3D.setAutoGas(tvRemoteAutoGas);
    updateGasBtn(); focusRaceArena();
  };
  document.getElementById('btn-race-cam').onclick = function () {
    if (tvRacingEngineHandle && tvRacingEngineHandle.cycleCamera) tvRacingEngineHandle.cycleCamera();
    else if (window.RiffanRacing3D && window.RiffanRacing3D.cycleCamera) window.RiffanRacing3D.cycleCamera();
    focusRaceArena();
  };
  function restartRace(startMode) {
    tvRacingFinished = false;
    var ov = document.getElementById('race-finish-ov');
    if (ov) ov.style.display = 'none';
    if (startMode === 'solo') tvRemoteAutoGas = true;
    try { localStorage.setItem(TV_RACING_GAS_KEY, tvRemoteAutoGas ? '1' : '0'); } catch (eG) {}
    updateGasBtn();
    if (tvRacingEngineHandle && tvRacingEngineHandle.setAutoGas) tvRacingEngineHandle.setAutoGas(tvRemoteAutoGas);
    else if (window.RiffanRacing3D && window.RiffanRacing3D.setAutoGas) window.RiffanRacing3D.setAutoGas(tvRemoteAutoGas);
    tvRacingRemoteKeys.up = tvRemoteAutoGas && !tvRacingHasController;
    tvRacingRemoteKeys.down = false; tvRacingRemoteKeys.left = false; tvRacingRemoteKeys.right = false; tvRacingRemoteKeys.nitro = false;
    syncRemoteKeys();
    if (tvRacingEngineHandle && tvRacingEngineHandle.resetRace) tvRacingEngineHandle.resetRace();
    else if (window.RiffanRacing3D && window.RiffanRacing3D.resetRace) window.RiffanRacing3D.resetRace();
    focusRaceArena();
  }
  document.getElementById('btn-race-restart').onclick = function () { restartRace(tvRemoteAutoGas ? 'solo' : 'auto'); };
  document.getElementById('btn-race-replay').onclick = function () { restartRace(tvRemoteAutoGas ? 'solo' : 'auto'); };

  var stageEl = document.getElementById('tv-racing-stage'), statusPill = document.getElementById('race-gyro-pill');
  var kmhEl = document.getElementById('race-hud-kmh'), gearEl = document.getElementById('race-hud-gear');
  var lapEl = document.getElementById('race-hud-lap'), posEl = document.getElementById('race-hud-pos'), nitroEl = document.getElementById('race-hud-nitro');
  var finOv = document.getElementById('race-finish-ov'), finTitle = document.getElementById('race-fin-title'), finSub = document.getElementById('race-fin-sub');

  var racingHooks = {
    onTelemetry: function (t) {
      if (kmhEl) kmhEl.textContent = Math.round(t.speedKmh || 0) + ' KM/H';
      if (gearEl) gearEl.textContent = String(t.gear || 1);
      if (lapEl) lapEl.textContent = String(t.lap || 1) + '/' + String(t.totalLaps || 3);
      if (posEl) posEl.textContent = String(t.position || 1) + '/' + String(t.totalCars || 4);
      if (nitroEl) nitroEl.textContent = Math.round(t.nitroPct || 0) + '%';
      if (t.carId && t.carId !== selectedCarId) { selectedCarId = t.carId; if (garageOpen) renderGarageBar(); }
      if (typeof t.autoGas === 'boolean' && t.autoGas !== tvRemoteAutoGas) { tvRemoteAutoGas = t.autoGas; updateGasBtn(); }
      var nowMs = Date.now();
      if (tvRacingWs && tvRacingWs.readyState === 1 && tvRacingHasController && nowMs - tvRacingTelemetryPushAt >= 65) {
        tvRacingTelemetryPushAt = nowMs;
        try {
          tvRacingWs.send(JSON.stringify({ type: 'RACING_TV_TELEMETRY', payload: {
            roomId: raceRoom, speedKmh: t.speedKmh, rpmPct: t.rpmPct, gear: t.gear, lap: t.lap, totalLaps: t.totalLaps,
            position: t.position, totalCars: t.totalCars, nitroPct: t.nitroPct, collisionImpact: t.collisionImpact,
            offroad: Boolean(t.offroad), raceState: t.raceState, lapTimeMs: t.lapTimeMs, bestLapMs: t.bestLapMs,
            carId: selectedCarId, autoGas: tvRemoteAutoGas, targetSlot: 1
          }}));
          if (t.splitScreenActive && typeof t.p2SpeedKmh === 'number') {
            tvRacingWs.send(JSON.stringify({ type: 'RACING_TV_TELEMETRY', payload: {
              roomId: raceRoom, speedKmh: t.p2SpeedKmh, rpmPct: Math.min(99, 18 + Math.round((t.p2SpeedKmh % 60) * 1.3)),
              gear: Math.min(7, Math.max(1, Math.floor(t.p2SpeedKmh / 48) + 1)), lap: t.p2Lap || 1, totalLaps: t.totalLaps,
              position: t.p2Position || 2, totalCars: t.totalCars, nitroPct: typeof t.p2NitroPct === 'number' ? t.p2NitroPct : 100,
              collisionImpact: t.p2CollisionImpact || 0, offroad: false, raceState: t.raceState, targetSlot: 2
            }}));
          }
        } catch (e) {}
      }
    },
    onFinish: function (summary) {
      tvRacingFinished = true;
      if (finTitle) finTitle.textContent = summary.position === 1 ? '🏆 ¡1º PUESTO · CAMPEÓN GP!' : '🏁 ¡POSICIÓN #' + summary.position + '!';
      if (finSub) finSub.textContent = 'Tiempo total: ' + formatLapClockMs(summary.totalTimeMs) + (summary.bestLapMs > 0 ? ' · Mejor vuelta: ' + formatLapClockMs(summary.bestLapMs) : '');
      if (finOv) { finOv.style.display = '-webkit-flex'; finOv.style.display = 'flex'; }
      var rb = document.getElementById('btn-race-replay');
      if (rb && rb.focus) rb.focus();
    },
    onContextLost: function () {
      if (tvRacingContextLostTimer) clearTimeout(tvRacingContextLostTimer);
      tvRacingContextLostTimer = setTimeout(function () {
        tvRacingContextLostTimer = null;
        if (tvRacingUsingFallback || !stageEl || TV_GAME_ACTIVE !== 'racing3d') return;
        var hasCanvas = stageEl.querySelector('canvas'), glOk = false;
        try { if (hasCanvas && hasCanvas.getContext) { var g = hasCanvas.getContext('webgl2') || hasCanvas.getContext('webgl'); glOk = Boolean(g && !(g.isContextLost && g.isContextLost())); } } catch (e) {}
        if (glOk) return;
        if (typeof showToast === 'function') showToast('Activando modo GP turbo fluido...');
        unmountActiveRacingEngine(); startCompatibleEngine();
      }, 650);
    }
  };

  function setEngineLabel(label) {
    var el = document.getElementById('race-engine-mode'); if (el) el.textContent = label;
  }
  function isCurrentRace() { return TV_GAME_ACTIVE === 'racing3d' && raceToken === TV_GAME_OPEN_TOKEN && stageEl && document.documentElement.contains(stageEl); }
  function startCompatibleEngine() {
    if (!isCurrentRace()) return;
    tvRacingUsingFallback = true;
    setEngineLabel('Motor 2.5D TV');
    try { tvRacingEngineHandle = mountEs5RacingFallback(stageEl, racingHooks, { initialCarId: selectedCarId, initialAutoGas: tvRemoteAutoGas }); syncRemoteKeys(); } catch (error) { setEngineLabel('Gráficos no disponibles'); var back = document.getElementById('btn-game-back'); if (back) back.focus(); }
  }
  function bootRacingEngineOrFallback() {
    if (!isCurrentRace()) return;
    if (window.RiffanRacing3D && window.RiffanRacing3D.mount) {
      try {
        stageEl.innerHTML = '';
        window.RiffanRacing3D.mount(stageEl, racingHooks, { initialCarId: selectedCarId, initialAutoGas: tvRemoteAutoGas });
        var mode = typeof window.RiffanRacing3D.getRenderMode === 'function' ? window.RiffanRacing3D.getRenderMode() : 'unknown';
        if (mode === 'canvas') tvRacingUsingFallback = true;
        setEngineLabel(mode === 'webgl' ? 'WebGL 3D' : mode === 'canvas' ? 'Motor 2.5D TV' : 'Motor adaptativo');
        syncRemoteKeys();
        return;
      } catch (mountErr) { unmountActiveRacingEngine(); }
    }
    startCompatibleEngine();
  }
  if (window.RiffanRacing3D && window.RiffanRacing3D.mount) {
    bootRacingEngineOrFallback();
  } else {
    stageEl.innerHTML = '<div class="tv-race-loading">Preparando el circuito…</div>';
    var mountedOnce = false;
    function finishBoot() {
      if (mountedOnce || !isCurrentRace()) return;
      mountedOnce = true;
      if (tvRacingBootTimer) { clearTimeout(tvRacingBootTimer); tvRacingBootTimer = null; }
      bootRacingEngineOrFallback();
    }
    tvRacingBootTimer = setTimeout(finishBoot, 8000);
    loadTvGameScriptOnce('/vendor/riffan-racing-3d.iife.js', finishBoot);
  }

  var raceLobby = typeof window.createTvDualQrLobby === 'function'
    ? window.createTvDualQrLobby(document.getElementById('race-arena'), { roomId: raceRoom, gameId: 'racing3d', title: 'Nitro GP · QR J1 y J2', onStartReady: restartRace })
    : null;
  tvRacingLobby = raceLobby;
  connectTvRacingGyroWs(raceRoom, statusPill, raceLobby);

  tvGameKeyHandler = function (e, code) {
    if (raceLobby && !raceLobby.isReady()) return false;
    if (code === 457 || code === 77 || code === 403) { var menu = document.getElementById('btn-race-garage'); if (menu) menu.focus(); if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 71) { garageOpen = !garageOpen; renderGarageBar(); if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 65) {
      tvRemoteAutoGas = !tvRemoteAutoGas;
      try { localStorage.setItem(TV_RACING_GAS_KEY, tvRemoteAutoGas ? '1' : '0'); } catch (eG) {}
      if (tvRacingEngineHandle && tvRacingEngineHandle.setAutoGas) tvRacingEngineHandle.setAutoGas(tvRemoteAutoGas);
    else if (window.RiffanRacing3D && window.RiffanRacing3D.setAutoGas) window.RiffanRacing3D.setAutoGas(tvRemoteAutoGas);
      updateGasBtn(); if (e.preventDefault) e.preventDefault(); return true;
    }
    if (garageOpen) {
      if (code === 37 || code === 21) { cycleCarStep(-1); if (e.preventDefault) e.preventDefault(); return true; }
      if (code === 39 || code === 22) { cycleCarStep(1); if (e.preventDefault) e.preventDefault(); return true; }
      if (code === 13 || code === 23 || code === 66 || code === 32) { garageOpen = false; renderGarageBar(); if (e.preventDefault) e.preventDefault(); return true; }
    }
    if (tvRacingFinished && (code === 13 || code === 23 || code === 66 || code === 32)) { if (e.preventDefault) e.preventDefault(); restartRace('solo'); return true; }
    if (code === 37 || code === 21) { tvRacingRemoteKeys.left = true; syncRemoteKeys(); if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 39 || code === 22) { tvRacingRemoteKeys.right = true; syncRemoteKeys(); if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 38 || code === 19) { tvRemoteAutoGas = true; updateGasBtn(); tvRacingRemoteKeys.up = true; tvRacingRemoteKeys.down = false; syncRemoteKeys(); if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 40 || code === 20) { tvRemoteAutoGas = false; updateGasBtn(); tvRacingRemoteKeys.up = false; tvRacingRemoteKeys.down = true; syncRemoteKeys(); if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 13 || code === 23 || code === 66 || code === 32) {
      if (tvRacingNitroTimer) { clearTimeout(tvRacingNitroTimer); tvRacingNitroTimer = null; }
      tvRacingRemoteKeys.nitro = true; syncRemoteKeys(); if (e.preventDefault) e.preventDefault(); return true;
    }
    if (code === 67 || code === 166 || code === 427) {
      if (tvRacingEngineHandle && tvRacingEngineHandle.cycleCamera) tvRacingEngineHandle.cycleCamera();
      else if (window.RiffanRacing3D && window.RiffanRacing3D.cycleCamera) window.RiffanRacing3D.cycleCamera();
      if (e.preventDefault) e.preventDefault(); return true;
    }
    if (code === 82) { restartRace(tvRemoteAutoGas ? 'solo' : 'auto'); if (e.preventDefault) e.preventDefault(); return true; }
    return false;
  };
  tvGameKeyUpHandler = function (_e, code) {
    if (code === 37 || code === 21) { tvRacingRemoteKeys.left = false; syncRemoteKeys(); return true; }
    if (code === 39 || code === 22) { tvRacingRemoteKeys.right = false; syncRemoteKeys(); return true; }
    if (code === 38 || code === 19) { tvRacingRemoteKeys.up = false; syncRemoteKeys(); return true; }
    if (code === 40 || code === 20) { tvRacingRemoteKeys.down = false; syncRemoteKeys(); return true; }
    if (code === 13 || code === 23 || code === 66 || code === 32) {
      if (tvRacingNitroTimer) clearTimeout(tvRacingNitroTimer);
      tvRacingNitroTimer = setTimeout(function () { tvRacingRemoteKeys.nitro = false; syncRemoteKeys(); tvRacingNitroTimer = null; }, 380);
      return true;
    }
    return false;
  };
}
window.startTvRacingGame = startTvRacingGame;
