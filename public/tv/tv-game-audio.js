/* ============================================================================
 * RIFFANTV — TIZEN-NATIVE HARDWARE AUDIO ENGINE + 3D SPRITE LOADER (ES5 SAFE)
 * Guarantees loud, crisp SFX, arcade music & Flemish voice on Samsung Tizen TV
 * and Google TV using DOM-mounted HTML5 <audio> pools (0 EUR / Zero AI cost).
 * ============================================================================ */
(function () {
  var SFX_NAMES = [
    'click', 'jump', 'coin', 'powerup', 'boost', 'laser',
    'explosion', 'splash', 'flip', 'correct', 'wrong', 'win'
  ];
  var POOL_SIZE = 3;
  var audioRack = null;
  var sfxPools = {};
  var sfxIdx = {};
  var bgmEl = null;
  var voiceEl = null;
  var audioUnlocked = false;
  var isMuted = false;
  var bgmDesired = false;

  function ensureRack() {
    if (audioRack) return audioRack;
    var rack = document.getElementById('tv-game-audio-rack');
    if (!rack) {
      rack = document.createElement('div');
      rack.id = 'tv-game-audio-rack';
      rack.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;left:-9999px;top:-9999px;';
      if (document.body) document.body.appendChild(rack);
    }
    audioRack = rack;
    return rack;
  }

  function makeAudioEl(src, loop, vol) {
    var el = document.createElement('audio');
    el.preload = 'auto';
    el.loop = !!loop;
    el.volume = typeof vol === 'number' ? vol : 0.85;
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', '');
    if (src) el.src = src;
    var rack = ensureRack();
    if (rack) rack.appendChild(el);
    return el;
  }

  function initPools() {
    ensureRack();
    for (var i = 0; i < SFX_NAMES.length; i++) {
      var name = SFX_NAMES[i];
      if (!sfxPools[name]) {
        sfxPools[name] = [];
        sfxIdx[name] = 0;
        for (var p = 0; p < POOL_SIZE; p++) {
          sfxPools[name].push(makeAudioEl('/tv/assets/sfx/' + name + '.wav', false, 0.92));
        }
      }
    }
    if (!bgmEl) {
      bgmEl = makeAudioEl('/tv/assets/sfx/bgm_arcade.wav', true, 0.28);
    }
    if (!voiceEl) {
      voiceEl = makeAudioEl('', false, 1.0);
    }
  }

  function unlockHardwareAudio() {
    try { initPools(); } catch (e) {}
    // Resume Web Audio Context if present
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        if (!window.TV_GAME_CTX_AUDIO) window.TV_GAME_CTX_AUDIO = new AC();
        if (window.TV_GAME_CTX_AUDIO.state === 'suspended' && window.TV_GAME_CTX_AUDIO.resume) {
          window.TV_GAME_CTX_AUDIO.resume();
        }
        var buf = window.TV_GAME_CTX_AUDIO.createBuffer(1, 1, 22050);
        var src = window.TV_GAME_CTX_AUDIO.createBufferSource();
        src.buffer = buf;
        src.connect(window.TV_GAME_CTX_AUDIO.destination);
        src.start(0);
      }
    } catch (e2) {}
    if (!audioUnlocked && sfxPools.click && sfxPools.click[0]) {
      audioUnlocked = true;
      try {
        var prime = sfxPools.click[0];
        var oldVol = prime.volume;
        prime.volume = 0.01;
        var pr = prime.play();
        if (pr && pr.then) {
          pr.then(function () {
            prime.pause();
            prime.currentTime = 0;
            prime.volume = oldVol;
          }).catch(function () {
            prime.volume = oldVol;
          });
        } else {
          prime.volume = oldVol;
        }
      } catch (e3) {}
    }
    if (bgmDesired && !isMuted && bgmEl && bgmEl.paused) {
      try {
        var bp = bgmEl.play();
        if (bp && bp.catch) bp.catch(function () {});
      } catch (e4) {}
    }
  }

  // Unlock on any TV remote key press or click
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', unlockHardwareAudio, true);
    window.addEventListener('click', unlockHardwareAudio, true);
    window.addEventListener('touchstart', unlockHardwareAudio, true);
  }

  function playSfx(name, volOverride) {
    if (isMuted) return;
    try {
      initPools();
      var pool = sfxPools[name];
      if (!pool || !pool.length) pool = sfxPools.click;
      if (!pool || !pool.length) return;
      var i = sfxIdx[name] || 0;
      sfxIdx[name] = (i + 1) % pool.length;
      var el = pool[i];
      el.volume = typeof volOverride === 'number' ? Math.max(0, Math.min(1, volOverride)) : 0.92;
      try { el.currentTime = 0; } catch (eTime) {}
      var p = el.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  function startBgm(vol) {
    bgmDesired = true;
    try {
      initPools();
      if (!bgmEl) return;
      bgmEl.volume = typeof vol === 'number' ? vol : 0.26;
      if (isMuted) return;
      if (bgmEl.paused) {
        var p = bgmEl.play();
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
  }

  function stopBgm() {
    bgmDesired = false;
    try {
      if (bgmEl) {
        bgmEl.pause();
        bgmEl.currentTime = 0;
      }
    } catch (e) {}
  }

  function setMuted(flag) {
    isMuted = !!flag;
    try {
      if (bgmEl) {
        if (isMuted) bgmEl.pause();
        else if (bgmDesired) {
          var p = bgmEl.play();
          if (p && p.catch) p.catch(function () {});
        }
      }
      if (voiceEl && isMuted) voiceEl.pause();
    } catch (e) {}
    return isMuted;
  }

  function toggleMute() {
    return setMuted(!isMuted);
  }

  function speakFlemish(text, slowMode, langCode) {
    if (isMuted || !text) return;
    var cleanText = String(text || '').trim();
    if (!cleanText) return;
    try {
      initPools();
      if (bgmEl && !bgmEl.paused) bgmEl.volume = 0.09;
      if (voiceEl) {
        voiceEl.pause();
        var url = '/api/tts/flemish?text=' + encodeURIComponent(cleanText) +
          (slowMode ? '&slow=1' : '&slow=0') +
          (langCode ? '&lang=' + encodeURIComponent(langCode) : '&lang=nl');
        voiceEl.src = url;
        voiceEl.volume = 1.0;
        voiceEl.onended = function () {
          if (bgmEl && !isMuted && bgmDesired) bgmEl.volume = 0.22;
        };
        voiceEl.onerror = function () {
          if (bgmEl && !isMuted && bgmDesired) bgmEl.volume = 0.22;
          fallbackWebSpeech(cleanText, slowMode, langCode);
        };
        voiceEl.load();
        var vp = voiceEl.play();
        if (vp && vp.catch) {
          vp.catch(function () {
            if (bgmEl && !isMuted && bgmDesired) bgmEl.volume = 0.22;
            fallbackWebSpeech(cleanText, slowMode, langCode);
          });
        }
        return;
      }
    } catch (e) {}
    fallbackWebSpeech(cleanText, slowMode, langCode);
  }

  function fallbackWebSpeech(text, slowMode, langCode) {
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = langCode === 'es' ? 'es-ES' : 'nl-BE';
      u.rate = slowMode ? 0.72 : 0.92;
      u.volume = 1.0;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  window.TV_AUDIO = {
    unlock: unlockHardwareAudio,
    playSfx: playSfx,
    startBgm: startBgm,
    stopBgm: stopBgm,
    toggleMute: toggleMute,
    setMuted: setMuted,
    isMuted: function () { return isMuted; },
    speakFlemish: speakFlemish
  };

  /* --- GLOBAL 3D SPRITE CACHE & DRAW HELPER (0ms Local Tizen PNGs) --- */
  var spriteMap = {};
  function getSprite(key) {
    if (!key) return null;
    if (!spriteMap[key]) {
      var img = new Image();
      img.src = '/tv/assets/sprites/' + key + '.png';
      spriteMap[key] = img;
    }
    var im = spriteMap[key];
    return (im && im.complete && im.naturalWidth > 0) ? im : null;
  }

  function preloadSprites(keys) {
    if (!keys || !keys.length) return;
    for (var i = 0; i < keys.length; i++) {
      getSprite(keys[i]);
    }
  }

  function drawSprite(ctx, key, cx, cy, w, h, rotRad, flipX, alpha) {
    var img = getSprite(key);
    if (!img) return false;
    ctx.save();
    if (typeof alpha === 'number') ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    if (rotRad) ctx.rotate(rotRad);
    if (flipX) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
    return true;
  }

  window.TV_SPRITES = {
    get: getSprite,
    preload: preloadSprites,
    draw: drawSprite,
    url: function (key) { return '/tv/assets/sprites/' + key + '.png'; },
    flagUrl: function (cc) { return '/tv/assets/flags/' + cc + '.png'; }
  };
})();
