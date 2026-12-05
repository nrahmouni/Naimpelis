/* ========================================================================= */
/* RIFFAN MAGIC CAM PARTY TV — Live Phone Rear Camera + 4 Party Modes        */
/* 100% Pure ES5 · Samsung Tizen 4-8 & Google TV Safe (-webkit-flex, 1080p)  */
/* Modes: 1) Estudio Mágico  2) ¡Atrapa Estrellas! (Kinect)                  */
/*        3) Fotomatón 3-2-1 4) Pictionary Vivo                              */
/* ========================================================================= */
(function () {
  var mcRoot = null;
  var mcWs = null;
  var mcRaf = null;
  var mcRoomCode = '';
  var mcMobileConnected = false;
  var mcDemoMode = false;
  var mcClosed = true;

  var mcCanvas = null;
  var mcCtx = null;
  var mcOffCanvas = null;
  var mcOffCtx = null;
  var mcFrameImg = null;
  var mcStageImg = null;
  var mcFrameReady = false;
  var mcDecodingImg = false;
  var mcDecodingAt = 0;
  var mcFrozen = false;
  var mcFrozenCanvas = null;
  var mcFrozenCtx = null;

  var mcRtcVideo = null;
  var mcRtcPc = null;
  var mcRtcActive = false;
  var mcRtcOfferId = 0;
  var mcRtcPendingIce = [];
  var mcLastWsFrameAt = 0;
  var mcPollInFlight = false;

  var mcLatestFace = null; // { x, y, w, h } normalized 0..1
  var mcLatestMotion = null; // 96-element array (12x8 grid)
  var mcMotionEnergy = 0;

  // Mode: 'studio' | 'catch' | 'booth' | 'pictionary'
  var mcMode = 'studio';
  var mcBrushIdx = 0;
  var mcBrushColor = '#38BDF8';
  var mcBrushSize = 16;
  var mcMaskIdx = 0;
  var mcFilterIdx = 0;
  var mcWeatherIdx = 0;
  var mcCamZoom = 1;
  var mcCamMirror = false;
  var mcActiveStrokeId = 0;

  var BRUSHES = [
    { id: 'neon', label: 'Neón', color: '#38BDF8', glow: '#38BDF8', size: 16 },
    { id: 'rainbow', label: 'Arcoíris', color: '#F472B6', glow: '#FACC15', size: 18 },
    { id: 'fire', label: 'Fuego', color: '#F97316', glow: '#EF4444', size: 22 },
    { id: 'stars', label: 'Estrellas', color: '#FDE047', glow: '#F59E0B', size: 28 },
    { id: 'confetti', label: 'Confeti', color: '#A855F7', glow: '#EC4899', size: 24 },
    { id: 'solid', label: 'Sólido', color: '#FFFFFF', glow: '#FFFFFF', size: 18 }
  ];

  var MASKS = [
    { id: 'none', label: 'Sin Máscara', sprite: '' },
    { id: 'lion', label: 'León 3D', sprite: 'lion', scale: 1.55, oy: -0.05 },
    { id: 'dog', label: 'Perrito', sprite: 'dog', scale: 1.5, oy: -0.05 },
    { id: 'cat', label: 'Gatito', sprite: 'cat', scale: 1.5, oy: -0.05 },
    { id: 'dino', label: 'Dino', sprite: 'dino', scale: 1.55, oy: -0.05 },
    { id: 'alien', label: 'Alien', sprite: 'alien', scale: 1.5, oy: -0.08 },
    { id: 'robot', label: 'Robot', sprite: 'robot', scale: 1.55, oy: -0.05 },
    { id: 'dragon', label: 'Dragón', sprite: 'dragon', scale: 1.65, oy: -0.1 },
    { id: 'crown', label: 'Corona Rey', sprite: 'crown', scale: 1.25, oy: -0.62 },
    { id: 'mustache', label: 'Gafas + Bigote', sprite: '_mustache', scale: 1.15, oy: 0 },
    { id: 'clown', label: 'Payaso', sprite: '_clown', scale: 1.2, oy: 0 }
  ];

  var FILTERS = [
    { id: 'normal', label: 'Normal' },
    { id: 'mirror', label: 'Espejo Loco' },
    { id: 'bighead', label: 'Caricatura' },
    { id: 'comic', label: 'Cómic Pop' },
    { id: 'pixel', label: '8-Bit Retro' },
    { id: 'thermal', label: 'Térmico' },
    { id: 'disco', label: 'Disco Neón' }
  ];

  var WEATHERS = [
    { id: 'none', label: 'Sin Clima' },
    { id: 'confetti', label: 'Confeti' },
    { id: 'snow', label: 'Nieve' },
    { id: 'bubbles', label: 'Burbujas' },
    { id: 'fireworks', label: 'Fuegos' }
  ];

  var BOOTH_PROMPTS = [
    '¡PONED CARA DE MONSTRUO GIGANTE!',
    '¡TODOS CON LA LENGUA FUERA!',
    '¡SALTAD CON LAS MANOS ARRIBA!',
    '¡POSE DE SUPERHÉROE DE PELÍCULA!',
    '¡CARA DE SORPRESA TOTAL!',
    '¡ABRAZO FAMILIAR AL MÁXIMO!',
    '¡HACED COMO UN DINOSAURIO!'
  ];

  var PICTIONARY_WORDS = [
    'SOL', 'CASA', 'GATO', 'PERRO', 'COCHE', 'COHETE', 'PIZZA', 'ÁRBOL',
    'DINOSAURIO', 'CORONA', 'ESTRELLAS', 'PESCADO', 'BARCO', 'AVIÓN',
    'HELADO', 'ROBOT', 'CORAZÓN', 'ARCOÍRIS', 'MARIPOSA', 'BALÓN'
  ];

  // Drawings, Stamps & Party Overlays
  var mcStrokes = []; // [{ x1,y1,x2,y2,brush,hue,color,size,strokeId }]
  var mcStamps = []; // [{ x,y,sprite,size,rot }]
  var mcParticles = [];
  var mcWeatherParts = [];
  var mcEmojiBlasts = []; // [{ emoji,x,y,vx,vy,sz,rot,vrot,life,maxLife }]
  var mcBanner = { text: '', color: '#FACC15', time: 0 };

  // TV Remote Cursor (normalized 0..1)
  var mcCur = { x: 0.5, y: 0.5, painting: false, vx: 0, vy: 0 };
  var mcKeys = {};
  var mcHue = 0;
  var mcLastTime = 0;

  // Catch Game state (Kinect Motion)
  var mcCatch = { active: false, time: 45, score: 0, best: 0, items: [], spawnT: 0, combo: 0, flash: 0 };

  // Photobooth state
  var mcBooth = { prompt: BOOTH_PROMPTS[0], counting: false, countVal: 0, countTimer: 0, flashAlpha: 0, polaroidImg: null, polaroidTimer: 0, photoUrl: '' };

  // Pictionary state
  var mcPict = { active: false, word: '', time: 45, score: 0, round: 1, revealT: 0 };

  var mcToastMsg = '';
  var mcToastT = 0;

  function sfx(name, vol) {
    try {
      if (window.TV_AUDIO && typeof window.TV_AUDIO.playSfx === 'function') {
        window.TV_AUDIO.playSfx(name, vol || 0.85);
      }
    } catch (e) {}
  }

  function showMcToast(msg) {
    mcToastMsg = String(msg || '');
    mcToastT = 2.4;
  }

  function getHttpOrigin() {
    if (typeof window.__RIFFAN_API_ORIGIN__ === 'string' && window.__RIFFAN_API_ORIGIN__.indexOf('http') === 0) {
      return window.__RIFFAN_API_ORIGIN__.replace(/\/+$/, '');
    }
    if (window.location && (window.location.protocol === 'http:' || window.location.protocol === 'https:')) {
      return window.location.origin;
    }
    return 'https://tvriffan.ai.studio';
  }

  function getWsBaseUrl() {
    var orig = getHttpOrigin();
    return orig.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:') + '/ws';
  }

  function sendWs(type, payload) {
    try {
      if (mcWs && mcWs.readyState === 1) {
        mcWs.send(JSON.stringify({ type: type, payload: payload || {} }));
      }
    } catch (e) {}
  }

  function sendToMobile(cmdObj) {
    if (!mcRoomCode) return;
    sendWs('CAM_PARTY_CMD', { code: mcRoomCode, cmd: cmdObj });
    try {
      var x = new XMLHttpRequest();
      x.open('POST', getHttpOrigin() + '/api/cam-party/cmd', true);
      x.setRequestHeader('Content-Type', 'application/json');
      x.send(JSON.stringify({ code: mcRoomCode, from: 'tv', cmd: cmdObj }));
    } catch (e) {}
  }

  function initWeatherParticles() {
    mcWeatherParts = [];
    var wId = WEATHERS[mcWeatherIdx].id;
    if (wId === 'none') return;
    var count = wId === 'fireworks' ? 36 : 55;
    var cols = ['#F43F5E', '#FACC15', '#38BDF8', '#4ADE80', '#C084FC', '#FB923C'];
    for (var i = 0; i < count; i++) {
      mcWeatherParts.push({
        x: Math.random() * 1920,
        y: Math.random() * 1080,
        vx: (Math.random() - 0.5) * (wId === 'snow' ? 60 : 120),
        vy: wId === 'bubbles' ? -(70 + Math.random() * 120) : (90 + Math.random() * 180),
        r: wId === 'bubbles' ? (16 + Math.random() * 28) : (7 + Math.random() * 11),
        col: cols[i % cols.length],
        rot: Math.random() * 6.28,
        life: Math.random() * 2.5
      });
    }
  }

  function spawnSparkles(x, y, col, n) {
    var count = n || 10;
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * 6.283;
      var spd = 90 + Math.random() * 260;
      mcParticles.push({
        x: x, y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        r: 5 + Math.random() * 9,
        col: col || '#FDE047',
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.9
      });
    }
  }

  function setMode(newMode) {
    var m = String(newMode || 'studio');
    if (m === 'stars') m = 'catch';
    if (m === 'photo') m = 'booth';
    mcMode = m;
    mcCatch.active = (mcMode === 'catch');
    mcPict.active = (mcMode === 'pictionary');
    if (mcMode === 'catch') {
      mcCatch.time = 45;
      mcCatch.score = 0;
      mcCatch.combo = 0;
      mcCatch.items = [];
      mcCatch.spawnT = 0.2;
      sfx('powerup', 0.9);
      showMcToast('¡MUEVE LAS MANOS PARA ATRAPAR ESTRELLAS!');
    } else if (mcMode === 'booth') {
      mcBooth.prompt = BOOTH_PROMPTS[Math.floor(Math.random() * BOOTH_PROMPTS.length)];
      mcBooth.counting = false;
      mcBooth.polaroidTimer = 0;
      sfx('click', 0.85);
      showMcToast('FOTOMATÓN: Pulsa OK o [0] para ¡3-2-1 PATATA!');
    } else if (mcMode === 'pictionary') {
      mcStrokes = [];
      mcStamps = [];
      mcPict.score = 0;
      mcPict.round = 1;
      startNextPictionaryWord();
      sfx('powerup', 0.9);
    } else {
      sfx('click', 0.8);
      showMcToast('ESTUDIO MÁGICO: Dibuja, cambia máscaras y efectos');
    }
    updateToolbarActiveUi();
    sendToMobile({ action: 'sync_mode', mode: mcMode });
  }

  function startNextPictionaryWord() {
    var w = PICTIONARY_WORDS[Math.floor(Math.random() * PICTIONARY_WORDS.length)];
    mcPict.word = w;
    mcPict.time = 45;
    mcPict.revealT = 0;
    mcStrokes = [];
    sendToMobile({ action: 'pictionary_word', word: w });
    showMcToast('PALABRA SECRETA ENVIADA AL MÓVIL · ¡A DIBUJAR!');
  }

  function triggerPhotoboothSnap() {
    if (mcBooth.counting) return;
    mcBooth.counting = true;
    mcBooth.countVal = 3;
    mcBooth.countTimer = 0.95;
    sfx('click', 0.95);
  }

  function captureAndUploadPolaroid() {
    if (!mcCanvas) return;
    try {
      // Render Polaroid composite into temp canvas
      var pCan = document.createElement('canvas');
      pCan.width = 1280;
      pCan.height = 860;
      var pCtx = pCan.getContext('2d');
      pCtx.fillStyle = '#FFFFFF';
      pCtx.fillRect(0, 0, 1280, 860);
      pCtx.drawImage(mcCanvas, 0, 0, 1920, 1080, 36, 36, 1208, 680);
      pCtx.strokeStyle = '#E2E8F0';
      pCtx.lineWidth = 4;
      pCtx.strokeRect(36, 36, 1208, 680);
      pCtx.fillStyle = '#0F172A';
      pCtx.font = '900 42px Outfit, sans-serif';
      pCtx.textAlign = 'center';
      pCtx.fillText('RIFFAN MAGIC CAM PARTY · ' + mcBooth.prompt, 640, 785);
      pCtx.fillStyle = '#7C3AED';
      pCtx.font = '700 24px sans-serif';
      pCtx.fillText('Foto tomada en vivo en Smart TV', 640, 828);

      var dataUrl = pCan.toDataURL('image/jpeg', 0.86);
      mcBooth.polaroidImg = pCan;
      mcBooth.polaroidTimer = 7.5;
      mcBooth.flashAlpha = 1.0;
      sfx('win', 0.95);
      showMcToast('📸 ¡FOTO GUARDADA! MIRA TU MÓVIL PARA DESCARGARLA');

      // Upload to server so mobile downloads with 1 tap
      var xhr = new XMLHttpRequest();
      xhr.open('POST', getHttpOrigin() + '/api/cam-party/photo', true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.onreadystatechange = function () {
        if (xhr.readyState === 4 && xhr.status >= 200 && xhr.status < 300) {
          try {
            var res = JSON.parse(xhr.responseText);
            if (res && res.url) {
              mcBooth.photoUrl = res.url;
              sendToMobile({ action: 'photo_ready', url: res.url });
            }
          } catch (e) {}
        }
      };
      xhr.send(JSON.stringify({ code: mcRoomCode || 'TV', imageData: dataUrl }));
    } catch (e) {}
  }

  function cycleMask(delta) {
    mcMaskIdx = (mcMaskIdx + (delta || 1) + MASKS.length) % MASKS.length;
    sfx('flip', 0.85);
    showMcToast('🎭 Máscara: ' + MASKS[mcMaskIdx].label);
    updateToolbarActiveUi();
  }

  function cycleFilter(delta) {
    mcFilterIdx = (mcFilterIdx + (delta || 1) + FILTERS.length) % FILTERS.length;
    sfx('flip', 0.85);
    showMcToast('✨ Efecto: ' + FILTERS[mcFilterIdx].label);
    updateToolbarActiveUi();
  }

  function cycleWeather(delta) {
    mcWeatherIdx = (mcWeatherIdx + (delta || 1) + WEATHERS.length) % WEATHERS.length;
    initWeatherParticles();
    sfx('splash', 0.85);
    showMcToast('🎉 Clima: ' + WEATHERS[mcWeatherIdx].label);
    updateToolbarActiveUi();
  }

  function cycleBrush(delta) {
    mcBrushIdx = (mcBrushIdx + (delta || 1) + BRUSHES.length) % BRUSHES.length;
    sfx('click', 0.8);
    showMcToast('🎨 Pincel: ' + BRUSHES[mcBrushIdx].label);
    updateToolbarActiveUi();
  }

  function getLiveCameraSource() {
    if (mcRtcActive && mcRtcVideo && mcRtcVideo.readyState >= 2 && mcRtcVideo.videoWidth > 0) {
      return mcRtcVideo;
    }
    if (mcFrameReady && mcFrameImg) {
      return mcFrameImg;
    }
    return null;
  }

  function toggleFreeze() {
    mcFrozen = !mcFrozen;
    var liveSrc = getLiveCameraSource();
    if (mcFrozen && mcFrozenCtx && liveSrc) {
      mcFrozenCtx.drawImage(liveSrc, 0, 0, 1920, 1080);
    }
    sfx('powerup', 0.85);
    showMcToast(mcFrozen ? '❄️ ¡IMAGEN CONGELADA! Pinta encima ahora' : '▶️ Cámara en vivo reanudada');
    updateToolbarActiveUi();
  }

  function clearCanvasArt() {
    mcStrokes = [];
    mcStamps = [];
    sfx('wrong', 0.7);
    showMcToast('🧹 Dibujos y pegatinas borrados');
  }

  function stampAtCursor() {
    var list = ['star', 'crown', 'heart', 'fire', 'balloon', 'dino', 'lion', 'unicorn', 'pizza', 'trophy'];
    var sp = list[Math.floor(Math.random() * list.length)];
    mcStamps.push({
      x: mcCur.x * 1920,
      y: mcCur.y * 1080,
      sprite: sp,
      size: 135,
      rot: (Math.random() - 0.5) * 0.35
    });
    if (mcStamps.length > 35) mcStamps.shift();
    spawnSparkles(mcCur.x * 1920, mcCur.y * 1080, '#FACC15', 14);
    sfx('coin', 0.9);
  }

  var mcLastTouchPt = null;
  var mcLastFrameSeq = 0;
  var mcLastCmdSeq = 0;
  var mcPollTimer = null;

  function applyIncomingTelemetry(p) {
    if (Array.isArray(p.faces) && p.faces.length > 0 && p.faces[0]) {
      mcLatestFace = p.faces[0];
    } else if (p.face && typeof p.face.x === 'number') {
      mcLatestFace = p.face;
    }
    if (Array.isArray(p.motion) && p.motion.length === 96) {
      mcLatestMotion = p.motion;
      var sum = 0;
      for (var mi = 0; mi < 96; mi++) sum += Number(p.motion[mi] || 0);
      mcMotionEnergy = sum / 96;
    }
  }

  function applyIncomingFrame(p) {
    if (!p || typeof p !== 'object') return;
    if (typeof p.seq === 'number' && p.seq > 0) {
      if (p.seq <= mcLastFrameSeq && (mcFrameReady || mcRtcActive)) {
        return;
      }
      mcLastFrameSeq = p.seq;
    }
    applyIncomingTelemetry(p);
    if (mcRtcActive && mcRtcVideo && mcRtcVideo.readyState >= 2 && mcRtcVideo.videoWidth > 0) {
      return;
    }
    var imgStr = typeof p.frameData === 'string' ? p.frameData : (typeof p.jpg === 'string' ? p.jpg : '');
    if (!mcFrozen && imgStr) {
      var nowMs = Date.now();
      if (mcDecodingImg && (nowMs - mcDecodingAt < 500)) {
        return;
      }
      if (!mcFrameImg) mcFrameImg = new Image();
      if (!mcStageImg) mcStageImg = new Image();
      mcDecodingImg = true;
      mcDecodingAt = nowMs;
      mcStageImg.onload = function () {
        var tmp = mcFrameImg;
        mcFrameImg = mcStageImg;
        mcStageImg = tmp;
        mcFrameReady = true;
        mcDecodingImg = false;
      };
      mcStageImg.onerror = function () {
        mcDecodingImg = false;
      };
      mcStageImg.src = imgStr.indexOf('data:') === 0 ? imgStr : ('data:image/jpeg;base64,' + imgStr);
      if (!mcMobileConnected) {
        mcMobileConnected = true;
        mcDemoMode = false;
        hideLobbyShowStage();
      }
    }
  }

  function findIdxById(arr, idOrIdx) {
    if (typeof idOrIdx === 'number' && isFinite(idOrIdx)) {
      return Math.max(0, Math.min(arr.length - 1, Math.floor(idOrIdx)));
    }
    var target = String(idOrIdx || '');
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].id === target) return i;
    }
    return -1;
  }

  function undoLastCanvasArt() {
    if (mcStrokes.length > 0) {
      var lastSid = mcStrokes[mcStrokes.length - 1].strokeId || 0;
      if (lastSid > 0) {
        while (mcStrokes.length > 0 && mcStrokes[mcStrokes.length - 1].strokeId === lastSid) {
          mcStrokes.pop();
        }
      } else {
        mcStrokes.splice(Math.max(0, mcStrokes.length - 8), 8);
      }
      sfx('click', 0.75);
      showMcToast('↩️ Último trazo deshecho');
      return;
    }
    if (mcStamps.length > 0) {
      mcStamps.pop();
      sfx('click', 0.75);
      showMcToast('↩️ Pegatina deshecha');
    }
  }

  function spawnEmojiBlast(emojiStr) {
    var em = String(emojiStr || '🎉');
    for (var i = 0; i < 14; i++) {
      mcEmojiBlasts.push({
        emoji: em,
        x: 240 + Math.random() * 1440,
        y: 1020 + Math.random() * 120,
        vx: (Math.random() - 0.5) * 320,
        vy: -(520 + Math.random() * 440),
        sz: 68 + Math.random() * 46,
        rot: (Math.random() - 0.5) * 0.6,
        vrot: (Math.random() - 0.5) * 2.4,
        life: 2.3 + Math.random() * 1.1,
        maxLife: 3.4
      });
    }
    if (mcEmojiBlasts.length > 70) mcEmojiBlasts.splice(0, mcEmojiBlasts.length - 70);
    sfx('coin', 0.85);
  }

  function handleMobileCommand(cmd) {
    if (!cmd || typeof cmd !== 'object') return;
    var act = cmd.action;
    if (act === 'draw_start') {
      mcLastTouchPt = { x: Number(cmd.x || 0), y: Number(cmd.y || 0) };
      mcActiveStrokeId += 1;
    } else if (act === 'draw_move') {
      var nx = Number(cmd.x || 0);
      var ny = Number(cmd.y || 0);
      var px = mcLastTouchPt ? mcLastTouchPt.x : nx;
      var py = mcLastTouchPt ? mcLastTouchPt.y : ny;
      mcLastTouchPt = { x: nx, y: ny };
      if (!mcActiveStrokeId) mcActiveStrokeId = 1;
      mcStrokes.push({
        x1: px * 1920, y1: py * 1080,
        x2: nx * 1920, y2: ny * 1080,
        brush: BRUSHES[mcBrushIdx].id,
        color: mcBrushColor,
        size: mcBrushSize,
        strokeId: mcActiveStrokeId,
        hue: (mcHue = (mcHue + 6) % 360)
      });
      if (mcStrokes.length > 900) mcStrokes.splice(0, 120);
      if (BRUSHES[mcBrushIdx].id === 'stars' || BRUSHES[mcBrushIdx].id === 'fire' || BRUSHES[mcBrushIdx].id === 'confetti') {
        spawnSparkles(nx * 1920, ny * 1080, mcBrushColor || BRUSHES[mcBrushIdx].color, 3);
      }
    } else if (act === 'draw_end') {
      mcLastTouchPt = null;
    } else if (act === 'draw_seg') {
      mcStrokes.push({
        x1: Number(cmd.x1 || 0) * 1920,
        y1: Number(cmd.y1 || 0) * 1080,
        x2: Number(cmd.x2 || 0) * 1920,
        y2: Number(cmd.y2 || 0) * 1080,
        brush: BRUSHES[mcBrushIdx].id,
        color: mcBrushColor,
        size: mcBrushSize,
        strokeId: mcActiveStrokeId || 1,
        hue: (mcHue = (mcHue + 6) % 360)
      });
      if (mcStrokes.length > 900) mcStrokes.splice(0, 120);
      if (BRUSHES[mcBrushIdx].id === 'stars' || BRUSHES[mcBrushIdx].id === 'fire' || BRUSHES[mcBrushIdx].id === 'confetti') {
        spawnSparkles(Number(cmd.x2 || 0) * 1920, Number(cmd.y2 || 0) * 1080, mcBrushColor || BRUSHES[mcBrushIdx].color, 3);
      }
    } else if ((act === 'mode' || act === 'set_mode') && cmd.mode) {
      setMode(cmd.mode);
    } else if (act === 'set_mask') {
      var mIdx = findIdxById(MASKS, cmd.id !== undefined ? cmd.id : cmd.index);
      if (mIdx >= 0) {
        mcMaskIdx = mIdx;
        sfx('flip', 0.85);
        showMcToast('🎭 Máscara: ' + MASKS[mcMaskIdx].label);
        updateToolbarActiveUi();
      }
    } else if (act === 'set_filter') {
      var fIdx = findIdxById(FILTERS, cmd.id !== undefined ? cmd.id : cmd.index);
      if (fIdx >= 0) {
        mcFilterIdx = fIdx;
        sfx('flip', 0.85);
        showMcToast('✨ Efecto: ' + FILTERS[mcFilterIdx].label);
        updateToolbarActiveUi();
      }
    } else if (act === 'set_weather') {
      var wIdx = findIdxById(WEATHERS, cmd.id !== undefined ? cmd.id : cmd.index);
      if (wIdx >= 0) {
        mcWeatherIdx = wIdx;
        initWeatherParticles();
        sfx('splash', 0.85);
        showMcToast('🎉 Clima: ' + WEATHERS[mcWeatherIdx].label);
        updateToolbarActiveUi();
      }
    } else if (act === 'set_brush') {
      var bIdx = findIdxById(BRUSHES, cmd.id !== undefined ? cmd.id : cmd.index);
      if (bIdx >= 0) {
        mcBrushIdx = bIdx;
        sfx('click', 0.8);
        showMcToast('🎨 Pincel: ' + BRUSHES[mcBrushIdx].label);
        updateToolbarActiveUi();
      }
    } else if (act === 'set_brush_color' && typeof cmd.color === 'string') {
      mcBrushColor = cmd.color;
      showMcToast('🎨 Color cambiado');
    } else if (act === 'set_brush_size' && cmd.size) {
      mcBrushSize = Math.max(8, Math.min(48, Number(cmd.size) || 16));
      showMcToast('🖌️ Tamaño pincel: ' + mcBrushSize + 'px');
    } else if (act === 'undo') {
      undoLastCanvasArt();
    } else if (act === 'emoji_blast') {
      spawnEmojiBlast(cmd.emoji || '🎉');
    } else if (act === 'banner_text') {
      var bTxt = String(cmd.text || '').trim().slice(0, 64);
      if (bTxt) {
        mcBanner.text = bTxt;
        mcBanner.color = typeof cmd.color === 'string' ? cmd.color : '#FACC15';
        mcBanner.time = 5.5;
        sfx('powerup', 0.9);
      }
    } else if (act === 'set_camera_view') {
      if (typeof cmd.zoom === 'number') mcCamZoom = Math.max(1, Math.min(2.5, cmd.zoom));
      if (typeof cmd.mirror === 'boolean') mcCamMirror = cmd.mirror;
      showMcToast('📷 Zoom ' + mcCamZoom.toFixed(1) + 'x' + (mcCamMirror ? ' · Espejo ON' : ''));
    } else if (act === 'mask_next' || act === 'mask') {
      cycleMask(1);
    } else if (act === 'filter_next' || act === 'filter') {
      cycleFilter(1);
    } else if (act === 'weather_next' || act === 'weather') {
      cycleWeather(1);
    } else if (act === 'brush_next' || act === 'brush') {
      cycleBrush(1);
    } else if (act === 'freeze') {
      toggleFreeze();
    } else if (act === 'clear') {
      clearCanvasArt();
    } else if (act === 'snap') {
      if (mcMode !== 'booth') setMode('booth');
      triggerPhotoboothSnap();
    } else if (act === 'stamp') {
      mcCur.x = typeof cmd.x === 'number' ? cmd.x : (0.2 + Math.random() * 0.6);
      mcCur.y = typeof cmd.y === 'number' ? cmd.y : (0.2 + Math.random() * 0.6);
      stampAtCursor();
    } else if (act === 'sfx') {
      var sfxPool = ['boost', 'powerup', 'coin', 'explosion', 'win', 'splash'];
      var chosen = cmd.sound || sfxPool[Math.floor(Math.random() * sfxPool.length)];
      sfx(chosen, 0.95);
      spawnSparkles(960 + (Math.random() - 0.5) * 600, 540 + (Math.random() - 0.5) * 300, '#38BDF8', 18);
    } else if (act === 'telemetry') {
      applyIncomingTelemetry(cmd);
    } else if (act === 'webrtc_offer' && cmd.sdp) {
      handleRtcOffer(cmd);
    } else if (act === 'webrtc_ice' && cmd.candidate) {
      handleRtcIce(cmd);
    } else if (act === 'pictionary_correct') {
      if (mcMode === 'pictionary') {
        mcPict.score += 100;
        mcPict.round += 1;
        sfx('win', 0.95);
        spawnSparkles(960, 540, '#4ADE80', 28);
        startNextPictionaryWord();
      }
    }
  }

  function closeRtcReceiver() {
    mcRtcActive = false;
    mcRtcPendingIce = [];
    if (mcRtcPc) {
      try {
        mcRtcPc.onicecandidate = null;
        mcRtcPc.ontrack = null;
        mcRtcPc.onaddstream = null;
        mcRtcPc.onconnectionstatechange = null;
        mcRtcPc.close();
      } catch (e) {}
      mcRtcPc = null;
    }
    if (mcRtcVideo) {
      try { mcRtcVideo.pause(); mcRtcVideo.srcObject = null; } catch (e) {}
    }
  }

  function bindRtcRemoteStream(stream) {
    if (!mcRtcVideo || !stream) return;
    try {
      mcRtcVideo.srcObject = stream;
      var playP = mcRtcVideo.play ? mcRtcVideo.play() : null;
      if (playP && typeof playP.catch === 'function') playP.catch(function () {});
    } catch (e) {}
  }

  function handleRtcOffer(cmd) {
    var PC = window.RTCPeerConnection || window.webkitRTCPeerConnection;
    var SD = window.RTCSessionDescription;
    if (!PC || !SD || !cmd || !cmd.sdp) return;
    closeRtcReceiver();
    var offerId = Number(cmd.offerId || 0);
    mcRtcOfferId = offerId;
    try {
      mcRtcPc = new PC({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' }
        ]
      });
      mcRtcPc.onicecandidate = function (ev) {
        if (ev && ev.candidate && mcRtcOfferId === offerId) {
          var cand = ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate;
          sendToMobile({ action: 'webrtc_ice', offerId: offerId, candidate: cand });
        }
      };
      mcRtcPc.ontrack = function (ev) {
        var st = (ev && ev.streams && ev.streams[0]) ? ev.streams[0] : (ev && ev.track ? new MediaStream([ev.track]) : null);
        if (st) bindRtcRemoteStream(st);
      };
      mcRtcPc.onaddstream = function (ev) {
        if (ev && ev.stream) bindRtcRemoteStream(ev.stream);
      };
      mcRtcPc.onconnectionstatechange = function () {
        if (!mcRtcPc || mcRtcOfferId !== offerId) return;
        var st = mcRtcPc.connectionState;
        if (st === 'failed' || st === 'closed') {
          mcRtcActive = false;
          sendToMobile({ action: 'webrtc_active', active: false });
        }
      };
      mcRtcPc.setRemoteDescription(new SD({ type: cmd.type || 'offer', sdp: cmd.sdp }))
        .then(function () {
          while (mcRtcPendingIce.length) {
            var c = mcRtcPendingIce.shift();
            if (c && window.RTCIceCandidate) {
              mcRtcPc.addIceCandidate(new window.RTCIceCandidate(c)).catch(function () {});
            }
          }
          return mcRtcPc.createAnswer();
        })
        .then(function (ans) {
          return mcRtcPc.setLocalDescription(ans).then(function () { return ans; });
        })
        .then(function (ans) {
          if (mcRtcOfferId !== offerId) return;
          sendToMobile({ action: 'webrtc_answer', offerId: offerId, type: ans.type, sdp: ans.sdp });
        })
        .catch(function () {});
    } catch (e) {}
  }

  function handleRtcIce(cmd) {
    if (!mcRtcPc || !cmd || !cmd.candidate || !window.RTCIceCandidate) return;
    if (cmd.offerId && mcRtcOfferId && Number(cmd.offerId) !== mcRtcOfferId) return;
    try {
      if (mcRtcPc.remoteDescription && mcRtcPc.remoteDescription.type) {
        mcRtcPc.addIceCandidate(new window.RTCIceCandidate(cmd.candidate)).catch(function () {});
      } else {
        mcRtcPendingIce.push(cmd.candidate);
      }
    } catch (e) {}
  }

  function hostRoomViaHttp() {
    // Set an immediate local optimistic 4-digit code so QR NEVER stays blank!
    if (!mcRoomCode) {
      mcRoomCode = String(1000 + Math.floor(Math.random() * 9000));
      renderLobbyQr();
    }
    try {
      var x = new XMLHttpRequest();
      x.open('POST', getHttpOrigin() + '/api/cam-party/host', true);
      x.setRequestHeader('Content-Type', 'application/json');
      x.onreadystatechange = function () {
        if (x.readyState === 4 && x.status >= 200 && x.status < 300) {
          try {
            var d = JSON.parse(x.responseText);
            if (d && d.ok && d.code) {
              mcRoomCode = String(d.code);
              renderLobbyQr();
              sendWs('CAM_PARTY_HOST', { code: mcRoomCode });
            }
          } catch (e) {}
        }
      };
      x.send(JSON.stringify({ code: mcRoomCode }));
    } catch (e) {}
  }

  function startHttpPollFallback() {
    if (mcPollTimer) clearInterval(mcPollTimer);
    mcPollInFlight = false;
    mcPollTimer = setInterval(function () {
      if (mcClosed || !mcRoomCode || mcPollInFlight) return;
      var wsOpen = Boolean(mcWs && mcWs.readyState === 1);
      var wsReceivingRecent = wsOpen && (Date.now() - mcLastWsFrameAt < 1800);
      // Do NOT hammer Cloud Run with HTTP polls when WebSocket or direct WebRTC is alive!
      if (wsOpen && (mcRtcActive || wsReceivingRecent)) return;
      mcPollInFlight = true;
      try {
        var x = new XMLHttpRequest();
        var frameParam = (mcRtcActive || wsReceivingRecent) ? 999999999 : mcLastFrameSeq;
        x.open('GET', getHttpOrigin() + '/api/cam-party/poll/' + encodeURIComponent(mcRoomCode) + '?sinceFrame=' + frameParam + '&sinceCmd=' + mcLastCmdSeq, true);
        x.onreadystatechange = function () {
          if (x.readyState !== 4) return;
          mcPollInFlight = false;
          if (x.status < 200 || x.status >= 300) return;
          try {
            var d = JSON.parse(x.responseText);
            if (!d || !d.ok || !d.active) return;
            if (d.peersCount > 0 && !mcMobileConnected) {
              mcMobileConnected = true;
              mcDemoMode = false;
              hideLobbyShowStage();
              sfx('win', 0.9);
              showMcToast('📱 ¡CÁMARA DEL MÓVIL CONECTADA EN VIVO!');
              sendToMobile({ action: 'sync_mode', mode: mcMode });
            }
            if (d.frame) applyIncomingFrame(d.frame);
            if (Array.isArray(d.cmds)) {
              for (var ci = 0; ci < d.cmds.length; ci++) {
                mcLastCmdSeq = Math.max(mcLastCmdSeq, Number(d.cmds[ci].seq || 0));
                handleMobileCommand(d.cmds[ci].cmd);
              }
            }
          } catch (e) {}
        };
        x.send();
      } catch (e) { mcPollInFlight = false; }
    }, 240);
  }

  function connectMagicCamWs() {
    closeWsOnly();
    hostRoomViaHttp();
    startHttpPollFallback();
    try {
      mcWs = new WebSocket(getWsBaseUrl());
      mcWs.onopen = function () {
        sendWs('CAM_PARTY_HOST', { code: mcRoomCode });
      };
      mcWs.onmessage = function (ev) {
        try {
          var msg = JSON.parse(ev.data);
          var t = msg.type;
          var p = msg.payload || {};
          if (t === 'CAM_PARTY_HOSTED' && p.code) {
            mcRoomCode = String(p.code).toUpperCase();
            renderLobbyQr();
          } else if (t === 'CAM_PARTY_PEER_JOINED' || (t === 'CAM_PARTY_PEERS' && Array.isArray(p.peers) && p.peers.length > 0)) {
            if (!mcMobileConnected) {
              mcMobileConnected = true;
              mcDemoMode = false;
              hideLobbyShowStage();
              sfx('win', 0.9);
              showMcToast('📱 ¡CÁMARA DEL MÓVIL CONECTADA EN VIVO!');
              sendToMobile({ action: 'sync_mode', mode: mcMode });
              sendToMobile({ action: 'webrtc_request_offer' });
            }
          } else if (t === 'CAM_PARTY_PEERS' && Array.isArray(p.peers) && p.peers.length === 0 && mcMobileConnected) {
            mcMobileConnected = false;
            closeRtcReceiver();
            showMcToast('📱 Móvil desconectado · Escanea de nuevo el QR');
          } else if (t === 'CAM_PARTY_FRAME') {
            mcLastWsFrameAt = Date.now();
            applyIncomingFrame(p);
          } else if (t === 'CAM_PARTY_CMD') {
            mcLastWsFrameAt = Date.now();
            handleMobileCommand(p.cmd || p);
          }
        } catch (e) {}
      };
      mcWs.onclose = function () {
        mcWs = null;
        if (!mcClosed) {
          setTimeout(function () {
            if (!mcClosed && !mcWs) connectMagicCamWs();
          }, 2500);
        }
      };
    } catch (e) {}
  }

  function closeWsOnly() {
    if (mcPollTimer) {
      clearInterval(mcPollTimer);
      mcPollTimer = null;
    }
    try {
      if (mcWs) {
        try { sendWs('CAM_PARTY_LEAVE', { code: mcRoomCode }); } catch (e) {}
        mcWs.onclose = null;
        mcWs.onmessage = null;
        mcWs.close();
      }
    } catch (e) {}
    mcWs = null;
  }

  function renderLobbyQr() {
    var lobby = document.getElementById('mc-lobby');
    if (!lobby) return;
    var codeEl = document.getElementById('mc-room-code');
    var urlEl = document.getElementById('mc-room-url');
    var qrEl = document.getElementById('mc-qr-box');
    var camUrl = getHttpOrigin() + '/cam-party?code=' + encodeURIComponent(mcRoomCode);
    if (codeEl) codeEl.textContent = mcRoomCode || '....';
    if (urlEl) urlEl.textContent = camUrl;
    if (qrEl) {
      var qrFn = window.buildQrSvgMarkup || (typeof buildQrSvgMarkup === 'function' ? buildQrSvgMarkup : null);
      if (typeof qrFn === 'function' && mcRoomCode) {
        qrEl.innerHTML = qrFn(camUrl);
        var svgNode = qrEl.querySelector('svg');
        if (svgNode) {
          svgNode.setAttribute('width', '246');
          svgNode.setAttribute('height', '246');
          svgNode.style.width = '246px';
          svgNode.style.height = '246px';
          svgNode.style.display = 'block';
        }
      } else {
        qrEl.innerHTML = '<div style="font-size:28px;font-weight:900;color:#0F172A;padding:20px;">' + (mcRoomCode || '...') + '</div>';
      }
    }
  }

  function hideLobbyShowStage() {
    var lobby = document.getElementById('mc-lobby');
    var stage = document.getElementById('mc-stage');
    if (lobby) lobby.style.display = 'none';
    if (stage) {
      stage.style.display = '-webkit-flex';
      stage.style.display = 'flex';
    }
    var firstBtn = document.getElementById('mc-btn-studio');
    if (firstBtn && firstBtn.focus) firstBtn.focus();
  }

  function showLobbyAgain() {
    var lobby = document.getElementById('mc-lobby');
    var stage = document.getElementById('mc-stage');
    if (stage) stage.style.display = 'none';
    if (lobby) {
      lobby.style.display = '-webkit-flex';
      lobby.style.display = 'flex';
    }
    renderLobbyQr();
  }

  function updateToolbarActiveUi() {
    var map = {
      'mc-btn-studio': mcMode === 'studio',
      'mc-btn-catch': mcMode === 'catch',
      'mc-btn-booth': mcMode === 'booth',
      'mc-btn-pictionary': mcMode === 'pictionary'
    };
    var ids = ['mc-btn-studio', 'mc-btn-catch', 'mc-btn-booth', 'mc-btn-pictionary'];
    for (var i = 0; i < ids.length; i++) {
      var b = document.getElementById(ids[i]);
      if (b) {
        b.style.background = map[ids[i]] ? '#7C3AED' : '#1E293B';
        b.style.borderColor = map[ids[i]] ? '#FACC15' : 'rgba(255,255,255,0.22)';
      }
    }
    var bMask = document.getElementById('mc-btn-mask');
    if (bMask) bMask.textContent = '🎭 ' + MASKS[mcMaskIdx].label;
    var bFilt = document.getElementById('mc-btn-filter');
    if (bFilt) bFilt.textContent = '✨ ' + FILTERS[mcFilterIdx].label;
    var bWea = document.getElementById('mc-btn-weather');
    if (bWea) bWea.textContent = '🎉 ' + WEATHERS[mcWeatherIdx].label;
    var bBru = document.getElementById('mc-btn-brush');
    if (bBru) bBru.textContent = '🎨 ' + BRUSHES[mcBrushIdx].label;
    var bFrz = document.getElementById('mc-btn-freeze');
    if (bFrz) bFrz.textContent = mcFrozen ? '▶️ Vivo' : '❄️ Congelar';
  }

  /* ========================================================================= */
  /* RENDER LOOP (1920x1080 60FPS CANVAS)                                      */
  /* ========================================================================= */
  function drawDemoLivingRoom(ctx, now) {
    var grad = ctx.createLinearGradient(0, 0, 1920, 1080);
    grad.addColorStop(0, '#1E1B4B');
    grad.addColorStop(0.5, '#312E81');
    grad.addColorStop(1, '#0F172A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1920, 1080);

    // Animated stage spotlights
    ctx.save();
    ctx.globalAlpha = 0.22;
    var sx1 = 960 + Math.sin(now * 0.9) * 520;
    var sx2 = 960 + Math.cos(now * 1.1) * 520;
    var g1 = ctx.createRadialGradient(sx1, 320, 20, sx1, 320, 420);
    g1.addColorStop(0, '#F472B6');
    g1.addColorStop(1, 'rgba(244,114,182,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, 1920, 1080);
    var g2 = ctx.createRadialGradient(sx2, 680, 20, sx2, 680, 420);
    g2.addColorStop(0, '#38BDF8');
    g2.addColorStop(1, 'rgba(56,189,248,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, 1920, 1080);
    ctx.restore();

    // Friendly cartoon silhouette in center so masks/caricatures show immediately in Demo mode
    var cx = 960 + Math.sin(now * 1.3) * 55;
    var cy = 510 + Math.cos(now * 2.0) * 18;
    ctx.save();
    ctx.fillStyle = '#4F46E5';
    ctx.beginPath();
    ctx.arc(cx, cy + 270, 210, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#FDBA74';
    ctx.beginPath();
    ctx.arc(cx, cy, 130, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(cx - 42, cy - 18, 15, 0, Math.PI * 2);
    ctx.arc(cx + 42, cy - 18, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy + 20, 46, 0.2, Math.PI - 0.2);
    ctx.stroke();
    ctx.restore();

    mcLatestFace = { x: (cx - 140) / 1920, y: (cy - 140) / 1080, w: 280 / 1920, h: 280 / 1080 };
  }

  function drawCameraBaseTransformed(ctx, src) {
    var srcW = src.videoWidth || src.width || 1280;
    var srcH = src.videoHeight || src.height || 720;
    ctx.save();
    if (mcCamMirror) {
      ctx.translate(1920, 0);
      ctx.scale(-1, 1);
    }
    if (mcCamZoom > 1.01) {
      var sw = srcW / mcCamZoom;
      var sh = srcH / mcCamZoom;
      var sx = (srcW - sw) * 0.5;
      var sy = (srcH - sh) * 0.5;
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, 1920, 1080);
    } else {
      ctx.drawImage(src, 0, 0, 1920, 1080);
    }
    ctx.restore();
  }

  function drawCameraWithFilter(ctx, now) {
    var filt = FILTERS[mcFilterIdx].id;
    var src = mcFrozen ? mcFrozenCanvas : getLiveCameraSource();

    if (!src) {
      drawDemoLivingRoom(ctx, now);
      return;
    }

    var srcW = src.videoWidth || src.width || 1280;
    var srcH = src.videoHeight || src.height || 720;

    if (filt === 'normal') {
      drawCameraBaseTransformed(ctx, src);
      return;
    }

    if (filt === 'mirror') {
      // Left half mirrored cleanly to right half (Hilarious Espejo Loco!)
      ctx.drawImage(src, 0, 0, srcW * 0.5, srcH, 0, 0, 960, 1080);
      ctx.save();
      ctx.translate(1920, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(src, 0, 0, srcW * 0.5, srcH, 0, 0, 960, 1080);
      ctx.restore();
      return;
    }

    if (filt === 'bighead') {
      // Normal background + magnified circular bulge over detected face or center (Caricature Big-Head!)
      drawCameraBaseTransformed(ctx, src);
      var f = mcLatestFace || { x: 0.36, y: 0.22, w: 0.28, h: 0.44 };
      var fx = (f.x + f.w * 0.5) * 1920;
      var fy = (f.y + f.h * 0.5) * 1080;
      var rad = Math.max(180, Math.min(340, f.w * 1920 * 0.85));
      ctx.save();
      ctx.beginPath();
      ctx.arc(fx, fy, rad, 0, Math.PI * 2);
      ctx.clip();
      var zoom = 1.65;
      var sx = Math.max(0, (fx / 1920) * srcW - (rad / (1920 * zoom)) * srcW);
      var sy = Math.max(0, (fy / 1080) * srcH - (rad / (1080 * zoom)) * srcH);
      var sw = (rad * 2 / (1920 * zoom)) * srcW;
      var sh = (rad * 2 / (1080 * zoom)) * srcH;
      ctx.drawImage(src, sx, sy, Math.max(10, sw), Math.max(10, sh), fx - rad, fy - rad, rad * 2, rad * 2);
      ctx.restore();
      ctx.strokeStyle = 'rgba(250,204,21,0.55)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(fx, fy, rad, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }

    if (filt === 'pixel') {
      // 8-Bit Retro Pixelated Camera (super fast offscreen downscale!)
      mcOffCanvas.width = 96;
      mcOffCanvas.height = 54;
      mcOffCtx.imageSmoothingEnabled = false;
      mcOffCtx.drawImage(src, 0, 0, 96, 54);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(mcOffCanvas, 0, 0, 96, 54, 0, 0, 1920, 1080);
      ctx.restore();
      return;
    }

    if (filt === 'comic' || filt === 'thermal' || filt === 'disco') {
      drawCameraBaseTransformed(ctx, src);
      ctx.save();
      if (filt === 'comic') {
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = 'rgba(255,230,60,0.28)';
        ctx.fillRect(0, 0, 1920, 1080);
        // Comic halftone frame
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 28;
        ctx.strokeRect(14, 14, 1892, 1052);
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 10;
        ctx.strokeRect(32, 32, 1856, 1016);
      } else if (filt === 'thermal') {
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = '#00E5FF';
        ctx.fillRect(0, 0, 1920, 1080);
        ctx.globalCompositeOperation = 'color';
        ctx.fillStyle = '#FF2A6D';
        ctx.fillRect(0, 0, 1920, 1080);
      } else if (filt === 'disco') {
        ctx.globalCompositeOperation = 'screen';
        var dh = Math.floor((now * 140) % 360);
        var dg = ctx.createLinearGradient(0, 0, 1920, 1080);
        dg.addColorStop(0, 'hsla(' + dh + ',100%,55%,0.38)');
        dg.addColorStop(0.5, 'hsla(' + ((dh + 120) % 360) + ',100%,55%,0.32)');
        dg.addColorStop(1, 'hsla(' + ((dh + 240) % 360) + ',100%,55%,0.38)');
        ctx.fillStyle = dg;
        ctx.fillRect(0, 0, 1920, 1080);
      }
      ctx.restore();
    }
  }

  function drawFaceMask(ctx) {
    var m = MASKS[mcMaskIdx];
    if (!m || m.id === 'none') return;
    var f = mcLatestFace || { x: 0.38, y: 0.24, w: 0.24, h: 0.36 };
    var cx = (f.x + f.w * 0.5) * 1920;
    var cy = (f.y + f.h * 0.5) * 1080;
    var fw = Math.max(190, f.w * 1920);
    var fh = Math.max(190, f.h * 1080);
    var sz = Math.max(fw, fh) * (m.scale || 1.4);

    if (m.sprite === '_mustache') {
      // Giant Cool Sunglasses + Curly Mustache!
      ctx.save();
      ctx.translate(cx, cy);
      // Glasses
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 8;
      var gw = fw * 0.42;
      var gh = fh * 0.22;
      ctx.beginPath();
      ctx.rect(-gw - 10, -fh * 0.22, gw, gh);
      ctx.rect(10, -fh * 0.22, gw, gh);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-10, -fh * 0.14);
      ctx.lineTo(10, -fh * 0.14);
      ctx.stroke();
      // Mustache
      ctx.fillStyle = '#29170D';
      ctx.beginPath();
      ctx.ellipse(-fw * 0.18, fh * 0.22, fw * 0.24, fh * 0.09, -0.25, 0, Math.PI * 2);
      ctx.ellipse(fw * 0.18, fh * 0.22, fw * 0.24, fh * 0.09, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (m.sprite === '_clown') {
      ctx.save();
      ctx.translate(cx, cy);
      // Afro rainbow tufts
      var cols = ['#EF4444', '#FACC15', '#38BDF8', '#22C55E', '#A855F7'];
      for (var i = 0; i < 5; i++) {
        ctx.fillStyle = cols[i];
        var ang = Math.PI + (i / 4) * Math.PI;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * fw * 0.58, Math.sin(ang) * fh * 0.56 - fh * 0.1, fw * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }
      // Giant Red Nose
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(0, fh * 0.05, fw * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.arc(-fw * 0.05, fh * 0.01, fw * 0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (m.sprite && window.TV_SPRITES && typeof window.TV_SPRITES.draw === 'function') {
      window.TV_SPRITES.draw(ctx, m.sprite, cx, cy + fh * (m.oy || 0), sz, sz);
    }
  }

  function drawStrokesAndStamps(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var i = 0; i < mcStrokes.length; i++) {
      var st = mcStrokes[i];
      var sSize = Number(st.size || 16);
      if (st.brush === 'stars') {
        if (window.TV_SPRITES && window.TV_SPRITES.draw) {
          window.TV_SPRITES.draw(ctx, 'star', st.x2, st.y2, sSize * 2.1, sSize * 2.1);
        } else {
          ctx.fillStyle = st.color || '#FDE047';
          ctx.beginPath();
          ctx.arc(st.x2, st.y2, sSize * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
        continue;
      }
      if (st.brush === 'confetti') {
        ctx.fillStyle = 'hsl(' + st.hue + ',95%,60%)';
        ctx.fillRect(st.x2 - sSize * 0.65, st.y2 - sSize * 0.4, sSize * 1.3, sSize * 0.8);
        continue;
      }
      var col = st.brush === 'rainbow'
        ? ('hsl(' + st.hue + ',95%,60%)')
        : (st.brush === 'fire' ? '#F97316' : (st.color || '#38BDF8'));
      ctx.strokeStyle = col;
      ctx.lineWidth = sSize + (st.brush === 'fire' ? 6 : 0);
      ctx.beginPath();
      ctx.moveTo(st.x1, st.y1);
      ctx.lineTo(st.x2, st.y2);
      ctx.stroke();
      if (st.brush !== 'solid') {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(3, Math.round(sSize * 0.32));
        ctx.beginPath();
        ctx.moveTo(st.x1, st.y1);
        ctx.lineTo(st.x2, st.y2);
        ctx.stroke();
      }
    }
    ctx.restore();

    for (var j = 0; j < mcStamps.length; j++) {
      var sp = mcStamps[j];
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(sp.rot || 0);
      if (window.TV_SPRITES && window.TV_SPRITES.draw) {
        window.TV_SPRITES.draw(ctx, sp.sprite, 0, 0, sp.size, sp.size);
      }
      ctx.restore();
    }
  }

  function updateAndDrawCatchMode(ctx, dt) {
    if (!mcCatch.active) return;

    // Draw subtle motion sparkle indicators where hands move!
    if (mcLatestMotion) {
      var cw = 1920 / 12;
      var ch = 1080 / 8;
      ctx.save();
      for (var gy = 0; gy < 8; gy++) {
        for (var gx = 0; gx < 12; gx++) {
          var mv = Number(mcLatestMotion[gy * 12 + gx] || 0);
          if (mv > 28) {
            ctx.fillStyle = 'rgba(56,189,248,' + Math.min(0.45, mv / 160) + ')';
            ctx.beginPath();
            ctx.arc(gx * cw + cw * 0.5, gy * ch + ch * 0.5, 42, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    if (mcCatch.time > 0) {
      mcCatch.time = Math.max(0, mcCatch.time - dt);
      mcCatch.spawnT -= dt;
      if (mcCatch.spawnT <= 0) {
        mcCatch.spawnT = 0.62;
        var roll = Math.random();
        var kind = roll < 0.16 ? 'bomb' : (roll < 0.34 ? 'gem' : (roll < 0.62 ? 'coin' : 'star'));
        mcCatch.items.push({
          x: 160 + Math.random() * 1600,
          y: -80,
          vy: 230 + Math.random() * 190,
          kind: kind,
          pts: kind === 'gem' ? 50 : (kind === 'star' ? 25 : (kind === 'coin' ? 15 : -30)),
          sz: kind === 'bomb' ? 124 : 118,
          rot: 0
        });
      }

      for (var i = mcCatch.items.length - 1; i >= 0; i--) {
        var it = mcCatch.items[i];
        it.y += it.vy * dt;
        it.rot += dt * 2.2;

        // Check collision with Motion Grid OR TV remote cursor!
        var hit = false;
        var gxIdx = Math.max(0, Math.min(11, Math.floor((it.x / 1920) * 12)));
        var gyIdx = Math.max(0, Math.min(7, Math.floor((it.y / 1080) * 8)));
        if (mcLatestMotion && Number(mcLatestMotion[gyIdx * 12 + gxIdx] || 0) > 26) {
          hit = true;
        }
        var dxC = it.x - mcCur.x * 1920;
        var dyC = it.y - mcCur.y * 1080;
        if (dxC * dxC + dyC * dyC < 105 * 105) {
          hit = true;
        }

        if (hit) {
          mcCatch.score = Math.max(0, mcCatch.score + it.pts);
          if (mcCatch.score > mcCatch.best) mcCatch.best = mcCatch.score;
          if (it.kind === 'bomb') {
            mcCatch.combo = 0;
            mcCatch.flash = 0.45;
            sfx('explosion', 0.9);
            spawnSparkles(it.x, it.y, '#EF4444', 22);
          } else {
            mcCatch.combo += 1;
            sfx(it.kind === 'gem' ? 'powerup' : 'coin', 0.9);
            spawnSparkles(it.x, it.y, '#FDE047', 16);
          }
          mcCatch.items.splice(i, 1);
          continue;
        }

        if (it.y > 1160) {
          mcCatch.items.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.rotate(Math.sin(it.rot) * 0.2);
        if (window.TV_SPRITES && window.TV_SPRITES.draw) {
          window.TV_SPRITES.draw(ctx, it.kind, 0, 0, it.sz, it.sz);
        }
        ctx.restore();
      }
    }

    if (mcCatch.flash > 0) {
      mcCatch.flash = Math.max(0, mcCatch.flash - dt);
      ctx.fillStyle = 'rgba(239,68,68,' + (mcCatch.flash * 0.5) + ')';
      ctx.fillRect(0, 0, 1920, 1080);
    }

    // Giant HUD pill at top
    ctx.save();
    ctx.fillStyle = 'rgba(15,23,42,0.82)';
    ctx.fillRect(580, 20, 760, 88);
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 4;
    ctx.strokeRect(580, 20, 760, 88);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 38px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⭐ ' + mcCatch.score + ' PTS   ·   ⏱️ ' + Math.ceil(mcCatch.time) + 's   ·   🏆 ' + mcCatch.best, 960, 77);
    ctx.restore();

    if (mcCatch.time <= 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(15,23,42,0.86)';
      ctx.fillRect(460, 320, 1000, 360);
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 6;
      ctx.strokeRect(460, 320, 1000, 360);
      ctx.fillStyle = '#FACC15';
      ctx.font = '900 66px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('¡TIEMPO! ' + mcCatch.score + ' PUNTOS', 960, 460);
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 32px sans-serif';
      ctx.fillText('Pulsa OK para jugar otra ronda', 960, 560);
      ctx.restore();
    }
  }

  function updateAndDrawBoothAndPictionary(ctx, dt) {
    if (mcMode === 'booth') {
      // Prompt banner
      ctx.save();
      ctx.fillStyle = 'rgba(124,58,237,0.9)';
      ctx.fillRect(360, 20, 1200, 84);
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 4;
      ctx.strokeRect(360, 20, 1200, 84);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 34px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📸 ' + mcBooth.prompt, 960, 74);
      ctx.restore();

      if (mcBooth.counting) {
        mcBooth.countTimer -= dt;
        if (mcBooth.countTimer <= 0) {
          mcBooth.countVal -= 1;
          if (mcBooth.countVal <= 0) {
            mcBooth.counting = false;
            captureAndUploadPolaroid();
          } else {
            mcBooth.countTimer = 0.95;
            sfx('click', 0.95);
          }
        }
        if (mcBooth.counting) {
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.beginPath();
          ctx.arc(960, 520, 175, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 10;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '900 190px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(String(mcBooth.countVal), 960, 585);
          ctx.restore();
        }
      }

      if (mcBooth.polaroidTimer > 0 && mcBooth.polaroidImg) {
        mcBooth.polaroidTimer = Math.max(0, mcBooth.polaroidTimer - dt);
        ctx.save();
        ctx.translate(960, 510);
        ctx.rotate(-0.04);
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 35;
        ctx.drawImage(mcBooth.polaroidImg, -460, -310, 920, 620);
        ctx.restore();
      }

      if (mcBooth.flashAlpha > 0) {
        mcBooth.flashAlpha = Math.max(0, mcBooth.flashAlpha - dt * 2.2);
        ctx.fillStyle = 'rgba(255,255,255,' + mcBooth.flashAlpha + ')';
        ctx.fillRect(0, 0, 1920, 1080);
      }
    }

    if (mcMode === 'pictionary' && mcPict.active) {
      if (mcPict.time > 0) {
        mcPict.time = Math.max(0, mcPict.time - dt);
        if (mcPict.time === 0) {
          mcPict.revealT = 4.0;
          sfx('wrong', 0.85);
        }
      } else if (mcPict.revealT > 0) {
        mcPict.revealT -= dt;
        if (mcPict.revealT <= 0) startNextPictionaryWord();
      }
      ctx.save();
      ctx.fillStyle = 'rgba(15,23,42,0.86)';
      ctx.fillRect(460, 20, 1000, 86);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 4;
      ctx.strokeRect(460, 20, 1000, 86);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 34px Outfit, sans-serif';
      ctx.textAlign = 'center';
      var txt = mcPict.time > 0
        ? ('✏️ PICTIONARY · RONDA ' + mcPict.round + ' · ⏱️ ' + Math.ceil(mcPict.time) + 's · 🏆 ' + mcPict.score + ' PTS')
        : ('¡ERA: ' + mcPict.word + '! Siguiente palabra...');
      ctx.fillText(txt, 960, 74);
      ctx.restore();
    }
  }

  function updateAndDrawParticles(ctx, dt) {
    var wId = WEATHERS[mcWeatherIdx].id;
    if (wId !== 'none') {
      for (var wi = 0; wi < mcWeatherParts.length; wi++) {
        var wp = mcWeatherParts[wi];
        wp.x += wp.vx * dt;
        wp.y += wp.vy * dt;
        wp.rot += dt * 3;
        if (wId === 'bubbles') {
          if (wp.y < -40) { wp.y = 1120; wp.x = Math.random() * 1920; }
          ctx.save();
          ctx.strokeStyle = 'rgba(186,230,253,0.85)';
          ctx.lineWidth = 3;
          ctx.fillStyle = 'rgba(56,189,248,0.22)';
          ctx.beginPath();
          ctx.arc(wp.x, wp.y, wp.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (wId === 'snow') {
          if (wp.y > 1100) { wp.y = -20; wp.x = Math.random() * 1920; }
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.beginPath();
          ctx.arc(wp.x, wp.y, wp.r * 0.75, 0, Math.PI * 2);
          ctx.fill();
        } else if (wId === 'fireworks') {
          wp.life -= dt;
          if (wp.life <= 0) {
            var fx = 220 + Math.random() * 1480;
            var fy = 150 + Math.random() * 520;
            spawnSparkles(fx, fy, wp.col, 14);
            wp.life = 1.4 + Math.random() * 1.8;
          }
        } else {
          if (wp.y > 1100) { wp.y = -20; wp.x = Math.random() * 1920; }
          ctx.save();
          ctx.translate(wp.x, wp.y);
          ctx.rotate(wp.rot);
          ctx.fillStyle = wp.col;
          ctx.fillRect(-wp.r, -wp.r * 0.5, wp.r * 2, wp.r);
          ctx.restore();
        }
      }
    }

    for (var pi = mcParticles.length - 1; pi >= 0; pi--) {
      var pt = mcParticles[pi];
      pt.life -= dt;
      if (pt.life <= 0) { mcParticles.splice(pi, 1); continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 320 * dt;
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.col;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function updateCursorAndDraw(ctx, dt) {
    var speed = 0.48;
    var ox = mcCur.x;
    var oy = mcCur.y;
    if (mcKeys.left) mcCur.x = Math.max(0.03, mcCur.x - speed * dt);
    if (mcKeys.right) mcCur.x = Math.min(0.97, mcCur.x + speed * dt);
    if (mcKeys.up) mcCur.y = Math.max(0.06, mcCur.y - speed * dt);
    if (mcKeys.down) mcCur.y = Math.min(0.86, mcCur.y + speed * dt);

    if (mcCur.painting && (mcCur.x !== ox || mcCur.y !== oy)) {
      mcStrokes.push({
        x1: ox * 1920, y1: oy * 1080,
        x2: mcCur.x * 1920, y2: mcCur.y * 1080,
        brush: BRUSHES[mcBrushIdx].id,
        hue: (mcHue = (mcHue + 7) % 360)
      });
      if (mcStrokes.length > 900) mcStrokes.splice(0, 120);
    }

    // Draw glowing magic wand cursor
    var cx = mcCur.x * 1920;
    var cy = mcCur.y * 1080;
    ctx.save();
    ctx.strokeStyle = mcCur.painting ? '#FACC15' : '#FFFFFF';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, mcCur.painting ? 26 : 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = BRUSHES[mcBrushIdx].color;
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function tickLoop(ts) {
    if (mcClosed) return;
    var now = (ts || Date.now()) / 1000;
    var dt = mcLastTime ? Math.min(0.05, Math.max(0.004, now - mcLastTime)) : 0.016;
    mcLastTime = now;

    if (mcCtx && mcCanvas) {
      drawCameraWithFilter(mcCtx, now);
      drawFaceMask(mcCtx);
      drawStrokesAndStamps(mcCtx);
      updateAndDrawCatchMode(mcCtx, dt);
      updateAndDrawBoothAndPictionary(mcCtx, dt);
      updateAndDrawParticles(mcCtx, dt);
      updateCursorAndDraw(mcCtx, dt);

      for (var ei = mcEmojiBlasts.length - 1; ei >= 0; ei--) {
        var eb = mcEmojiBlasts[ei];
        eb.life -= dt;
        if (eb.life <= 0) { mcEmojiBlasts.splice(ei, 1); continue; }
        eb.x += eb.vx * dt;
        eb.y += eb.vy * dt;
        eb.vy += 420 * dt;
        eb.rot += eb.vrot * dt;
        mcCtx.save();
        mcCtx.globalAlpha = Math.max(0, Math.min(1, eb.life / 0.8));
        mcCtx.translate(eb.x, eb.y);
        mcCtx.rotate(eb.rot);
        mcCtx.font = Math.round(eb.sz) + 'px sans-serif';
        mcCtx.textAlign = 'center';
        mcCtx.textBaseline = 'middle';
        mcCtx.fillText(eb.emoji, 0, 0);
        mcCtx.restore();
      }

      if (mcBanner.time > 0 && mcBanner.text) {
        mcBanner.time = Math.max(0, mcBanner.time - dt);
        mcCtx.save();
        mcCtx.fillStyle = 'rgba(15,23,42,0.9)';
        mcCtx.fillRect(260, 28, 1400, 96);
        mcCtx.strokeStyle = mcBanner.color || '#FACC15';
        mcCtx.lineWidth = 5;
        mcCtx.strokeRect(260, 28, 1400, 96);
        mcCtx.fillStyle = '#FFFFFF';
        mcCtx.font = '900 44px Outfit, sans-serif';
        mcCtx.textAlign = 'center';
        mcCtx.fillText(mcBanner.text, 960, 92);
        mcCtx.restore();
      }

      if (mcToastT > 0) {
        mcToastT = Math.max(0, mcToastT - dt);
        mcCtx.save();
        mcCtx.fillStyle = 'rgba(15,23,42,0.9)';
        mcCtx.fillRect(320, 810, 1280, 74);
        mcCtx.strokeStyle = '#A855F7';
        mcCtx.lineWidth = 4;
        mcCtx.strokeRect(320, 810, 1280, 74);
        mcCtx.fillStyle = '#FFFFFF';
        mcCtx.font = '800 30px Outfit, sans-serif';
        mcCtx.textAlign = 'center';
        mcCtx.fillText(mcToastMsg, 960, 858);
        mcCtx.restore();
      }
    }

    mcRaf = window.requestAnimationFrame(tickLoop);
  }

  /* ========================================================================= */
  /* REMOTE CONTROL KEY HANDLING (100% TV D-PAD + NUMBER SHORTCUTS)            */
  /* ========================================================================= */
  function handleKeyDown(e, code) {
    var lobby = document.getElementById('mc-lobby');
    if (lobby && lobby.style.display !== 'none') {
      if (code === 13 || code === 23 || code === 66) {
        var actEl = document.activeElement;
        if (actEl && lobby.contains(actEl) && actEl.click) {
          if (e.preventDefault) e.preventDefault();
          actEl.click();
          return true;
        }
      }
      return false;
    }

    var toolbar = document.getElementById('mc-toolbar');
    var active = document.activeElement;
    var inToolbar = Boolean(toolbar && active && toolbar.contains(active));

    // Number shortcuts work ANYTIME on Samsung TV remote!
    if (code === 49) { setMode('studio'); return true; }
    if (code === 50) { setMode('catch'); return true; }
    if (code === 51) { setMode('booth'); return true; }
    if (code === 52) { setMode('pictionary'); return true; }
    if (code === 53) { cycleMask(1); return true; }
    if (code === 54) { cycleFilter(1); return true; }
    if (code === 55) { cycleWeather(1); return true; }
    if (code === 56) { cycleBrush(1); return true; }
    if (code === 57) { toggleFreeze(); return true; }
    if (code === 48) {
      if (mcMode !== 'booth') setMode('booth');
      triggerPhotoboothSnap();
      return true;
    }

    if (inToolbar) {
      var btns = toolbar.querySelectorAll('button');
      var idx = -1;
      for (var i = 0; i < btns.length; i++) if (btns[i] === active) { idx = i; break; }
      if (code === 37 || code === 21) {
        if (e.preventDefault) e.preventDefault();
        btns[(idx - 1 + btns.length) % btns.length].focus();
        return true;
      }
      if (code === 39 || code === 22) {
        if (e.preventDefault) e.preventDefault();
        btns[(idx + 1) % btns.length].focus();
        return true;
      }
      if (code === 38 || code === 19) {
        if (e.preventDefault) e.preventDefault();
        if (idx >= 7 && btns[idx - 7]) {
          btns[idx - 7].focus();
          return true;
        }
        // Move focus UP onto the canvas cursor to draw with D-Pad!
        if (active.blur) active.blur();
        showMcToast('✨ MODO PINCEL MANDO: Flechas mueven · OK pinta/sella · Abajo vuelve al menú');
        return true;
      }
      if (code === 40 || code === 20) {
        if (e.preventDefault) e.preventDefault();
        if (idx >= 0 && idx < 7 && btns[idx + 7]) {
          btns[idx + 7].focus();
        }
        return true;
      }
      if (code === 13 || code === 23 || code === 66) {
        if (e.preventDefault) e.preventDefault();
        active.click();
        return true;
      }
      return true;
    }

    // Canvas cursor control!
    if (code === 37 || code === 21) { mcKeys.left = true; if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 39 || code === 22) { mcKeys.right = true; if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 38 || code === 19) { mcKeys.up = true; if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 40 || code === 20) {
      if (mcCur.y >= 0.84 && toolbar) {
        mcKeys.down = false;
        var b0 = toolbar.querySelector('button');
        if (b0 && b0.focus) b0.focus();
      } else {
        mcKeys.down = true;
      }
      if (e.preventDefault) e.preventDefault();
      return true;
    }
    if (code === 13 || code === 23 || code === 66 || code === 32) {
      if (e.preventDefault) e.preventDefault();
      if (mcMode === 'booth') {
        triggerPhotoboothSnap();
      } else if (mcMode === 'catch' && mcCatch.time <= 0) {
        setMode('catch');
      } else if (mcMode === 'pictionary') {
        mcPict.score += 100;
        mcPict.round += 1;
        sfx('win', 0.95);
        startNextPictionaryWord();
      } else {
        mcCur.painting = !mcCur.painting;
        if (mcCur.painting) {
          sfx('click', 0.8);
          showMcToast('🖌️ PINCEL ACTIVADO · Mueve las flechas para pintar');
        } else {
          stampAtCursor();
          showMcToast('⭐ ¡PEGATINA PUESTA! Pulsa OK otra vez para pintar');
        }
      }
      return true;
    }
    return false;
  }

  function handleKeyUp(_e, code) {
    if (code === 37 || code === 21) mcKeys.left = false;
    if (code === 39 || code === 22) mcKeys.right = false;
    if (code === 38 || code === 19) mcKeys.up = false;
    if (code === 40 || code === 20) mcKeys.down = false;
    return false;
  }

  function startMagicCamPartyGame(scr) {
    closeMagicCamPartyGame();
    if (!scr) return;
    mcClosed = false;
    mcMobileConnected = false;
    mcDemoMode = false;
    mcFrameReady = false;
    mcFrozen = false;
    mcStrokes = [];
    mcStamps = [];
    mcParticles = [];
    mcMode = 'studio';
    mcBrushIdx = 0;
    mcBrushColor = '#38BDF8';
    mcBrushSize = 16;
    mcMaskIdx = 0; // Masks 100% optional by default
    mcFilterIdx = 0;
    mcWeatherIdx = 0; // Weather effects 100% optional by default
    mcCamZoom = 1;
    mcCamMirror = false;
    mcEmojiBlasts = [];
    mcBanner = { text: '', color: '#FACC15', time: 0 };
    initWeatherParticles();

    if (window.TV_SPRITES && typeof window.TV_SPRITES.preload === 'function') {
      window.TV_SPRITES.preload(['lion', 'dog', 'cat', 'dino', 'alien', 'robot', 'dragon', 'crown', 'star', 'coin', 'gem', 'bomb', 'heart', 'fire', 'balloon', 'unicorn', 'pizza', 'trophy']);
    }

    scr.innerHTML = '';
    mcRoot = document.createElement('div');
    mcRoot.style.cssText = 'position:absolute;top:0;left:0;right:0;bottom:0;width:100%;height:100%;background:#050816;color:#FFF;overflow:hidden;font-family:Outfit,Plus Jakarta Sans,sans-serif;';

    // 1. LOBBY (QR + 4-digit code to connect phone Rear Camera — fits 960x540, 1280x720 & 1920x1080 cleanly)
    var lobbyHtml =
      '<div id="mc-lobby" style="position:absolute;top:0;left:0;right:0;bottom:0;box-sizing:border-box;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;padding:18px 28px;background:radial-gradient(circle at 50% 25%,#312E81 0%,#0F172A 60%,#020617 100%);">' +
        '<div style="font-size:14px;font-weight:900;letter-spacing:0.12em;color:#FACC15;margin-bottom:4px;text-align:center;">🎥 CÁMARA TRASERA DEL MÓVIL EN TU TELE</div>' +
        '<div style="font-size:32px;font-weight:900;color:#FFFFFF;margin-bottom:6px;text-align:center;max-width:94%;">RIFFAN MAGIC CAM PARTY TV</div>' +
        '<div style="font-size:15px;color:#CBD5E1;margin-bottom:16px;text-align:center;max-width:86%;line-height:1.35;">Escanea el QR con tu móvil para proyectar la cámara trasera en vivo: dibuja en el aire, máscaras opcionales, filtros, estrellas Kinect y Fotomatón.</div>' +
        '<div style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;background:rgba(15,23,42,0.9);border:3px solid rgba(168,85,247,0.65);border-radius:22px;padding:20px 26px;max-width:94%;box-sizing:border-box;">' +
          '<div id="mc-qr-box" style="width:224px;height:224px;min-width:224px;min-height:224px;box-sizing:border-box;background:#FFFFFF;border-radius:16px;padding:10px;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;margin-right:24px;overflow:hidden;"></div>' +
          '<div style="text-align:left;max-width:460px;">' +
            '<div style="font-size:14px;font-weight:800;color:#A78BFA;letter-spacing:0.1em;">CÓDIGO DE SALA CÁMARA</div>' +
            '<div id="mc-room-code" style="font-size:56px;font-weight:900;letter-spacing:0.15em;color:#FACC15;line-height:1.05;margin:4px 0 8px 0;">....</div>' +
            '<div id="mc-room-url" style="font-size:13px;color:#94A3B8;word-break:break-all;margin-bottom:14px;">Conectando sala...</div>' +
            '<div style="display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;">' +
              '<button type="button" id="mc-btn-demo" class="tv-btn-primary" tabindex="0" style="font-size:17px;padding:11px 20px;margin-right:10px;margin-bottom:6px;">✨ Probar Estudio sin Móvil (OK)</button>' +
              '<button type="button" id="mc-btn-exit-lobby" class="tv-btn" tabindex="0" style="font-size:17px;padding:11px 20px;margin-bottom:6px;">← Salir</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    // 2. LIVE STAGE (1920x1080 Canvas + Large 10-Foot 2-Row Tizen-Safe Toolbar)
    var bSty = 'margin:4px 5px;padding:10px 18px;min-height:46px;border-radius:14px;border:2px solid rgba(255,255,255,0.24);background:#1E293B;color:#FFF;font-weight:900;font-size:19px;cursor:pointer;';
    var stageHtml =
      '<div id="mc-stage" style="position:absolute;top:0;left:0;right:0;bottom:0;display:none;-webkit-flex-direction:column;flex-direction:column;background:#000;">' +
        '<video id="mc-rtc-video" autoplay playsinline webkit-playsinline muted style="position:absolute;top:0;left:0;width:2px;height:2px;opacity:0.01;pointer-events:none;"></video>' +
        '<canvas id="mc-canvas" width="1920" height="1080" style="position:absolute;top:0;left:0;width:100%;height:100%;display:block;"></canvas>' +
        '<div id="mc-toolbar" style="position:absolute;left:20px;right:20px;bottom:14px;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;-webkit-align-items:center;align-items:center;background:rgba(15,23,42,0.88);border:2px solid rgba(168,85,247,0.62);border-radius:20px;padding:10px 14px;z-index:5;">' +
          '<div style="display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;">' +
            '<button type="button" id="mc-btn-studio" tabindex="0" style="margin:4px 5px;padding:10px 18px;min-height:46px;border-radius:14px;border:2px solid #FACC15;background:#7C3AED;color:#FFF;font-weight:900;font-size:19px;cursor:pointer;">1 🎨 Estudio</button>' +
            '<button type="button" id="mc-btn-catch" tabindex="0" style="' + bSty + '">2 ⭐ Estrellas</button>' +
            '<button type="button" id="mc-btn-booth" tabindex="0" style="' + bSty + '">3 📸 Fotomatón</button>' +
            '<button type="button" id="mc-btn-pictionary" tabindex="0" style="' + bSty + '">4 ✏️ Pictionary</button>' +
            '<button type="button" id="mc-btn-snap" tabindex="0" style="margin:4px 5px;padding:10px 18px;min-height:46px;border-radius:14px;border:2px solid #FACC15;background:#DB2777;color:#FFF;font-weight:900;font-size:19px;cursor:pointer;">📸 Foto</button>' +
            '<button type="button" id="mc-btn-qr" tabindex="0" style="margin:4px 5px;padding:10px 18px;min-height:46px;border-radius:14px;border:2px solid rgba(255,255,255,0.24);background:#334155;color:#FFF;font-weight:900;font-size:19px;cursor:pointer;">📱 QR</button>' +
            '<button type="button" id="mc-btn-exit" tabindex="0" style="margin:4px 5px;padding:10px 18px;min-height:46px;border-radius:14px;border:2px solid #FCA5A5;background:#991B1B;color:#FFF;font-weight:900;font-size:19px;cursor:pointer;">✕ Salir</button>' +
          '</div>' +
          '<div style="display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;">' +
            '<button type="button" id="mc-btn-mask" tabindex="0" style="margin:4px 5px;padding:9px 16px;min-height:44px;border-radius:12px;border:2px solid rgba(255,255,255,0.24);background:#0F172A;color:#FDE047;font-weight:800;font-size:18px;cursor:pointer;">🎭 Sin Máscara</button>' +
            '<button type="button" id="mc-btn-filter" tabindex="0" style="margin:4px 5px;padding:9px 16px;min-height:44px;border-radius:12px;border:2px solid rgba(255,255,255,0.24);background:#0F172A;color:#38BDF8;font-weight:800;font-size:18px;cursor:pointer;">✨ Normal</button>' +
            '<button type="button" id="mc-btn-weather" tabindex="0" style="margin:4px 5px;padding:9px 16px;min-height:44px;border-radius:12px;border:2px solid rgba(255,255,255,0.24);background:#0F172A;color:#4ADE80;font-weight:800;font-size:18px;cursor:pointer;">🎉 Sin Clima</button>' +
            '<button type="button" id="mc-btn-brush" tabindex="0" style="margin:4px 5px;padding:9px 16px;min-height:44px;border-radius:12px;border:2px solid rgba(255,255,255,0.24);background:#0F172A;color:#F472B6;font-weight:800;font-size:18px;cursor:pointer;">🎨 Neón</button>' +
            '<button type="button" id="mc-btn-freeze" tabindex="0" style="margin:4px 5px;padding:9px 16px;min-height:44px;border-radius:12px;border:2px solid rgba(255,255,255,0.24);background:#0F172A;color:#FFF;font-weight:800;font-size:18px;cursor:pointer;">❄️ Congelar</button>' +
            '<button type="button" id="mc-btn-undo" tabindex="0" style="margin:4px 5px;padding:9px 16px;min-height:44px;border-radius:12px;border:2px solid rgba(255,255,255,0.24);background:#334155;color:#FFF;font-weight:800;font-size:18px;cursor:pointer;">↩️ Deshacer</button>' +
            '<button type="button" id="mc-btn-clear" tabindex="0" style="margin:4px 5px;padding:9px 16px;min-height:44px;border-radius:12px;border:2px solid rgba(255,255,255,0.24);background:#334155;color:#FFF;font-weight:800;font-size:18px;cursor:pointer;">🧹 Borrar</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    mcRoot.innerHTML = lobbyHtml + stageHtml;
    scr.appendChild(mcRoot);

    mcCanvas = document.getElementById('mc-canvas');
    mcCtx = mcCanvas ? mcCanvas.getContext('2d') : null;
    mcRtcVideo = document.getElementById('mc-rtc-video');
    if (mcRtcVideo) {
      mcRtcVideo.onplaying = function () {
        if (mcRtcVideo && mcRtcVideo.videoWidth > 0 && !mcRtcActive) {
          mcRtcActive = true;
          mcFrameReady = true;
          if (!mcMobileConnected) {
            mcMobileConnected = true;
            mcDemoMode = false;
            hideLobbyShowStage();
          }
          sendToMobile({ action: 'webrtc_active', active: true });
          showMcToast('⚡ VIDEO EN VIVO HD DIRECTO (60 FPS)');
        }
      };
    }
    mcOffCanvas = document.createElement('canvas');
    mcOffCtx = mcOffCanvas.getContext('2d');
    mcFrozenCanvas = document.createElement('canvas');
    mcFrozenCanvas.width = 1920;
    mcFrozenCanvas.height = 1080;
    mcFrozenCtx = mcFrozenCanvas.getContext('2d');

    // Wire buttons
    document.getElementById('mc-btn-demo').onclick = function () {
      mcDemoMode = true;
      hideLobbyShowStage();
      sfx('powerup', 0.9);
      showMcToast('✨ MODO DEMO · Pulsa 📱 QR cuando quieras conectar tu móvil');
    };
    document.getElementById('mc-btn-exit-lobby').onclick = function () {
      if (typeof window.closeTvGame === 'function') window.closeTvGame();
    };
    document.getElementById('mc-btn-studio').onclick = function () { setMode('studio'); };
    document.getElementById('mc-btn-catch').onclick = function () { setMode('catch'); };
    document.getElementById('mc-btn-booth').onclick = function () { setMode('booth'); };
    document.getElementById('mc-btn-pictionary').onclick = function () { setMode('pictionary'); };
    document.getElementById('mc-btn-mask').onclick = function () { cycleMask(1); };
    document.getElementById('mc-btn-filter').onclick = function () { cycleFilter(1); };
    document.getElementById('mc-btn-weather').onclick = function () { cycleWeather(1); };
    document.getElementById('mc-btn-brush').onclick = function () { cycleBrush(1); };
    document.getElementById('mc-btn-freeze').onclick = function () { toggleFreeze(); };
    document.getElementById('mc-btn-undo').onclick = function () { undoLastCanvasArt(); };
    document.getElementById('mc-btn-snap').onclick = function () {
      if (mcMode !== 'booth') setMode('booth');
      triggerPhotoboothSnap();
    };
    document.getElementById('mc-btn-clear').onclick = function () { clearCanvasArt(); };
    document.getElementById('mc-btn-qr').onclick = function () { showLobbyAgain(); };
    document.getElementById('mc-btn-exit').onclick = function () {
      if (typeof window.closeTvGame === 'function') window.closeTvGame();
    };

    updateToolbarActiveUi();
    tvGameKeyHandler = handleKeyDown;
    tvGameKeyUpHandler = handleKeyUp;

    connectMagicCamWs();
    mcLastTime = 0;
    mcRaf = window.requestAnimationFrame(tickLoop);

    setTimeout(function () {
      var bDemo = document.getElementById('mc-btn-demo');
      if (bDemo && bDemo.focus) bDemo.focus();
    }, 60);
  }

  function closeMagicCamPartyGame() {
    mcClosed = true;
    closeRtcReceiver();
    closeWsOnly();
    if (mcRaf) {
      window.cancelAnimationFrame(mcRaf);
      mcRaf = null;
    }
    mcKeys = {};
    mcStrokes = [];
    mcStamps = [];
    mcParticles = [];
    mcDecodingImg = false;
    if (mcRoot && mcRoot.parentNode) {
      mcRoot.parentNode.removeChild(mcRoot);
    }
    mcRoot = null;
    mcCanvas = null;
    mcCtx = null;
    mcRtcVideo = null;
  }

  window.startMagicCamPartyGame = startMagicCamPartyGame;
  window.closeMagicCamPartyGame = closeMagicCamPartyGame;
})();
