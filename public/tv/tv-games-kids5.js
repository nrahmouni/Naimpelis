/* ============================================================================
 * RIFFANTV — 5 SUPER JUEGOS PRO PARA NIÑOS (3D PNG SPRITES · TIZEN HARDWARE AUDIO)
 * 1. Super Kart Turbo GP (Perspectiva 3D estilo Mario Kart · 4 Coches · 3 Circuitos · 5 Copas)
 * 2. Dino Héroe Aventura (Plataformas estilo Mario Bros · Bloques ? · Doble Salto · 5 Niveles)
 * 3. Submarino Tesoro Marino (Océano Parallax · Imán/Escudo · Jefe Pulpo · 5 Niveles)
 * 4. Patrulla Galáctica Arcade (Disparo Triple · Explosiones 3D · Nave Nodriza Jefe · 5 Niveles)
 * 5. Memoria Súper Mundo (1P / 2P Turnos · Cartas 3D Gigantes · 4 Temáticas · 5 Niveles)
 * 100% ES5-Safe · 60 FPS · Escala Gigante 1920x1080 para Samsung Tizen & Google TV
 * ============================================================================ */
(function () {
  var k5Raf = null;
  var k5Cleanup = null;

  function sfx(name, vol) {
    if (window.TV_AUDIO && typeof window.TV_AUDIO.playSfx === 'function') {
      window.TV_AUDIO.playSfx(name, vol);
    }
  }
  function startMusic(vol) {
    if (window.TV_AUDIO && typeof window.TV_AUDIO.startBgm === 'function') {
      window.TV_AUDIO.startBgm(typeof vol === 'number' ? vol : 0.24);
    }
  }
  function stopMusic() {
    if (window.TV_AUDIO && typeof window.TV_AUDIO.stopBgm === 'function') {
      window.TV_AUDIO.stopBgm();
    }
  }
  function drawSpr(ctx, key, x, y, w, h, rot, flipX, alpha) {
    if (window.TV_SPRITES && window.TV_SPRITES.draw(ctx, key, x, y, w, h, rot, flipX, alpha)) return true;
    ctx.save();
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(x, y, Math.min(w, h) * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return false;
  }
  function preloadAll(keys) {
    if (window.TV_SPRITES) window.TV_SPRITES.preload(keys);
  }

  function getProgressKey(gameId) { return 'riffan_kids5_prog_v2_' + gameId; }
  function loadProgress(gameId) {
    try {
      var raw = localStorage.getItem(getProgressKey(gameId));
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return { unlocked: 1, stars: {} };
  }
  function saveProgress(gameId, lvl, stars) {
    try {
      var p = loadProgress(gameId);
      if (lvl >= p.unlocked && lvl < 5) p.unlocked = lvl + 1;
      var prev = p.stars[lvl] || 0;
      if (stars > prev) p.stars[lvl] = stars;
      localStorage.setItem(getProgressKey(gameId), JSON.stringify(p));
    } catch (e) {}
  }

  function stopKids5Active() {
    if (k5Raf) { cancelAnimationFrame(k5Raf); k5Raf = null; }
    if (k5Cleanup) { try { k5Cleanup(); } catch (e) {} k5Cleanup = null; }
    tvGameKeyHandler = null;
    tvGameKeyUpHandler = null;
  }
  window.closeTvKids5Game = function () {
    stopKids5Active();
    stopMusic();
  };

  function drawRoundRect(ctx, x, y, w, h, r) {
    var rad = Math.min(r || 12, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function spawnParticles(list, x, y, color, count, speed) {
    for (var i = 0; i < (count || 14); i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = (speed || 260) * (0.35 + Math.random() * 0.85);
      list.push({
        x: x, y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        r: 5 + Math.random() * 9,
        color: color || '#FACC15',
        life: 0.5 + Math.random() * 0.45
      });
    }
  }
  function updateAndDrawParticles(ctx, list, dt) {
    for (var i = list.length - 1; i >= 0; i--) {
      var p = list[i];
      p.life -= dt;
      if (p.life <= 0) { list.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 380 * dt;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.5));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawFloatingTexts(ctx, list, dt) {
    for (var i = list.length - 1; i >= 0; i--) {
      var f = list[i];
      f.life -= dt;
      if (f.life <= 0) { list.splice(i, 1); continue; }
      f.y -= 95 * dt;
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life * 1.8);
      ctx.font = '900 42px "Plus Jakarta Sans",Arial,sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color || '#FACC15';
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  /* --- GIANT 10-FOOT LIVING-ROOM SELECTOR SCREEN --- */
  function renderSelectorScreen(scr, cfg, onStart) {
    stopKids5Active();
    startMusic(0.20);
    var prog = loadProgress(cfg.id);
    var selChar = 0;
    var selTheme = 0;
    var selLevel = Math.min(5, Math.max(1, prog.unlocked || 1));
    var selPlayers = cfg.allow2P ? 1 : 1;
    var maxRow = cfg.allow2P ? 4 : 3;
    var rowFocus = maxRow;

    function buildHtml() {
      var charCards = '';
      for (var i = 0; i < cfg.chars.length; i++) {
        var c = cfg.chars[i];
        var act = (i === selChar);
        var foc = (rowFocus === 0 && act);
        charCards +=
          '<div class="k5-pick' + (act ? ' active' : '') + (foc ? ' focus' : '') + '" data-type="char" data-idx="' + i + '" style="width:23.5%;margin-right:1.5%;padding:14px;border-radius:20px;background:' + (act ? 'rgba(56,189,248,0.28)' : 'rgba(15,23,42,0.92)') + ';border:4px solid ' + (foc ? '#FACC15' : (act ? '#38BDF8' : 'rgba(255,255,255,0.18)')) + ';display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;cursor:pointer;box-sizing:border-box;">' +
            '<img src="/tv/assets/sprites/' + c.sprite + '.png" width="76" height="76" style="width:76px;height:76px;margin-right:12px;object-fit:contain;-webkit-flex-shrink:0;flex-shrink:0;" />' +
            '<div style="min-width:0;"><div style="font-size:22px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + c.name + '</div><div style="font-size:15px;font-weight:700;color:#CBD5E1;">' + c.trait + '</div></div>' +
          '</div>';
      }

      var themeCards = '';
      for (var t = 0; t < cfg.themes.length; t++) {
        var th = cfg.themes[t];
        var tact = (t === selTheme);
        var tfoc = (rowFocus === 1 && tact);
        themeCards +=
          '<div class="k5-pick" data-type="theme" data-idx="' + t + '" style="width:31.8%;margin-right:1.5%;padding:14px 18px;border-radius:20px;background:' + th.cardBg + ';border:4px solid ' + (tfoc ? '#FACC15' : (tact ? '#FFFFFF' : 'rgba(255,255,255,0.22)')) + ';display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;cursor:pointer;box-sizing:border-box;">' +
            '<img src="/tv/assets/sprites/' + th.iconSprite + '.png" width="62" height="62" style="width:62px;height:62px;margin-right:12px;object-fit:contain;-webkit-flex-shrink:0;flex-shrink:0;" />' +
            '<div style="min-width:0;"><div style="font-size:21px;font-weight:900;color:#fff;">' + th.name + '</div><div style="font-size:14px;font-weight:700;color:#E2E8F0;">' + th.desc + '</div></div>' +
          '</div>';
      }

      var lvlCards = '';
      for (var lv = 1; lv <= 5; lv++) {
        var unlocked = lv <= (prog.unlocked || 1);
        var st = prog.stars[lv] || 0;
        var lact = (lv === selLevel);
        var lfoc = (rowFocus === 2 && lact);
        var starStr = '';
        for (var s = 0; s < 3; s++) starStr += s < st ? '★' : '☆';
        lvlCards +=
          '<div class="k5-pick" data-type="lvl" data-idx="' + lv + '" style="width:18.6%;margin-right:1.4%;padding:12px;border-radius:18px;background:' + (lact ? 'rgba(250,204,21,0.26)' : 'rgba(15,23,42,0.92)') + ';border:4px solid ' + (lfoc ? '#FACC15' : (lact ? '#38BDF8' : 'rgba(255,255,255,0.18)')) + ';text-align:center;opacity:' + (unlocked ? '1' : '0.45') + ';cursor:pointer;box-sizing:border-box;">' +
            '<div style="font-size:22px;font-weight:900;color:#fff;">' + (unlocked ? ('Nivel ' + lv) : ('🔒 ' + lv)) + '</div>' +
            '<div style="font-size:20px;color:#FACC15;margin-top:4px;letter-spacing:3px;">' + starStr + '</div>' +
          '</div>';
      }

      var p2Html = '';
      if (cfg.allow2P) {
        var p2Foc = (rowFocus === 3);
        p2Html =
          '<div style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;margin-top:12px;">' +
            '<div style="font-size:20px;font-weight:900;color:#CBD5E1;width:220px;">👥 JUGADORES</div>' +
            '<div data-type="players" data-idx="1" style="width:36%;margin-right:14px;padding:13px 18px;border-radius:16px;text-align:center;font-size:21px;font-weight:900;cursor:pointer;background:' + (selPlayers === 1 ? '#2563EB' : 'rgba(15,23,42,0.92)') + ';border:4px solid ' + (p2Foc && selPlayers === 1 ? '#FACC15' : 'rgba(255,255,255,0.22)') + ';">🧑 1 JUGADOR</div>' +
            '<div data-type="players" data-idx="2" style="width:36%;padding:13px 18px;border-radius:16px;text-align:center;font-size:21px;font-weight:900;cursor:pointer;background:' + (selPlayers === 2 ? '#DB2777' : 'rgba(15,23,42,0.92)') + ';border:4px solid ' + (p2Foc && selPlayers === 2 ? '#FACC15' : 'rgba(255,255,255,0.22)') + ';">👫 2 JUGADORES</div>' +
          '</div>';
      }

      var playFoc = (rowFocus === maxRow);
      var isMuted = window.TV_AUDIO && window.TV_AUDIO.isMuted();
      scr.innerHTML =
        '<div style="position:absolute;top:0;left:0;right:0;bottom:0;width:100%;height:100%;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;-webkit-justify-content:space-between;justify-content:space-between;background:#080B18;background-image:radial-gradient(circle at 50% 10%,' + cfg.bgAccent + ' 0%,#080B18 65%,#04060D 100%);color:#fff;font-family:\'Plus Jakarta Sans\',Arial,sans-serif;box-sizing:border-box;padding:26px 42px;overflow:hidden;">' +
          '<div style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:space-between;justify-content:space-between;">' +
            '<div style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;">' +
              '<img src="/tv/assets/sprites/' + cfg.heroSprite + '.png" width="72" height="72" style="width:72px;height:72px;margin-right:16px;object-fit:contain;" />' +
              '<div>' +
                '<div style="font-size:34px;font-weight:900;color:#FACC15;">' + cfg.title + '</div>' +
                '<div style="font-size:18px;font-weight:700;color:#CBD5E1;">' + cfg.subtitle + '</div>' +
              '</div>' +
            '</div>' +
            '<div style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;">' +
              '<button type="button" id="k5-mute-btn" style="padding:12px 18px;margin-right:12px;border-radius:14px;background:#1E293B;color:#fff;border:3px solid rgba(255,255,255,0.28);font-size:18px;font-weight:900;cursor:pointer;">' + (isMuted ? '🔇 Sonido OFF' : '🔊 Sonido ON') + '</button>' +
              '<button type="button" id="k5-back-btn" style="padding:12px 20px;border-radius:14px;background:#334155;color:#fff;border:3px solid rgba(255,255,255,0.28);font-size:18px;font-weight:900;cursor:pointer;">⬅ Salir (BACK)</button>' +
            '</div>' +
          '</div>' +
          '<div style="margin:6px 0;">' +
            '<div style="margin-bottom:14px;"><div style="font-size:18px;font-weight:900;color:#93C5FD;margin-bottom:8px;">1. ELIGE TU ' + cfg.charLabel.toUpperCase() + ' (◀ ▶)</div><div style="display:-webkit-flex;display:flex;">' + charCards + '</div></div>' +
            '<div style="margin-bottom:14px;"><div style="font-size:18px;font-weight:900;color:#93C5FD;margin-bottom:8px;">2. ELIGE ' + cfg.themeLabel.toUpperCase() + ' (◀ ▶)</div><div style="display:-webkit-flex;display:flex;">' + themeCards + '</div></div>' +
            '<div><div style="font-size:18px;font-weight:900;color:#93C5FD;margin-bottom:8px;">3. ELIGE NIVEL (1–5)</div><div style="display:-webkit-flex;display:flex;">' + lvlCards + '</div></div>' +
            p2Html +
          '</div>' +
          '<div style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:space-between;justify-content:space-between;">' +
            '<div style="font-size:18px;color:#94A3B8;font-weight:700;">🎮 Mando TV: ▲▼ Fila · ◀▶ Cambiar · <b style="color:#FACC15;">OK ¡JUGAR!</b></div>' +
            '<button type="button" id="k5-play-btn" style="padding:18px 50px;border-radius:20px;background:#16A34A;color:#fff;border:5px solid ' + (playFoc ? '#FACC15' : '#86EFAC') + ';font-size:28px;font-weight:900;cursor:pointer;">▶ ¡EMPEZAR A JUGAR!</button>' +
          '</div>' +
        '</div>';

      var backBtn = scr.querySelector('#k5-back-btn');
      if (backBtn) backBtn.onclick = function () { closeTvGame(); };
      var muteBtn = scr.querySelector('#k5-mute-btn');
      if (muteBtn) muteBtn.onclick = function () {
        if (window.TV_AUDIO) window.TV_AUDIO.toggleMute();
        buildHtml();
      };
      var playBtn = scr.querySelector('#k5-play-btn');
      if (playBtn) playBtn.onclick = function () {
        sfx('powerup', 0.95);
        onStart({ charIdx: selChar, themeIdx: selTheme, level: selLevel, players: selPlayers });
      };
      var picks = scr.querySelectorAll('[data-type]');
      for (var k = 0; k < picks.length; k++) {
        (function (el) {
          el.onclick = function () {
            var tp = el.getAttribute('data-type');
            var ix = parseInt(el.getAttribute('data-idx'), 10);
            sfx('click', 0.8);
            if (tp === 'char') { selChar = ix; rowFocus = 0; }
            else if (tp === 'theme') { selTheme = ix; rowFocus = 1; }
            else if (tp === 'lvl' && ix <= (prog.unlocked || 1)) { selLevel = ix; rowFocus = 2; }
            else if (tp === 'players') { selPlayers = ix; rowFocus = 3; }
            buildHtml();
          };
        })(picks[k]);
      }
    }

    buildHtml();
    tvGameKeyHandler = function (e, code) {
      var up = (code === 38 || code === 19);
      var down = (code === 40 || code === 20);
      var left = (code === 37 || code === 21);
      var right = (code === 39 || code === 22);
      var ok = (code === 13 || code === 23 || code === 66 || code === 32);
      if (up) { if (e.preventDefault) e.preventDefault(); rowFocus = (rowFocus + maxRow) % (maxRow + 1); sfx('click', 0.7); buildHtml(); return true; }
      if (down) { if (e.preventDefault) e.preventDefault(); rowFocus = (rowFocus + 1) % (maxRow + 1); sfx('click', 0.7); buildHtml(); return true; }
      if (left || right) {
        if (e.preventDefault) e.preventDefault();
        var d = right ? 1 : -1;
        if (rowFocus === 0) selChar = (selChar + d + cfg.chars.length) % cfg.chars.length;
        else if (rowFocus === 1) selTheme = (selTheme + d + cfg.themes.length) % cfg.themes.length;
        else if (rowFocus === 2) {
          var maxU = prog.unlocked || 1;
          selLevel = ((selLevel - 1 + d + maxU) % maxU) + 1;
        } else if (cfg.allow2P && rowFocus === 3) {
          selPlayers = selPlayers === 1 ? 2 : 1;
        }
        sfx('click', 0.75);
        buildHtml();
        return true;
      }
      if (ok) {
        if (e.preventDefault) e.preventDefault();
        if (rowFocus < maxRow) {
          rowFocus = maxRow;
          sfx('click', 0.8);
          buildHtml();
        } else {
          sfx('powerup', 0.95);
          onStart({ charIdx: selChar, themeIdx: selTheme, level: selLevel, players: selPlayers });
        }
        return true;
      }
      return true;
    };
  }

  /* --- GIANT FULL-BLEED CANVAS STAGE + SLIM FLOATING HUD (TIZEN 4-8 SAFE) --- */
  function mountFullCanvas(scr, title, hintText) {
    scr.innerHTML =
      '<div style="position:absolute;top:0;left:0;right:0;bottom:0;width:100%;height:100%;background:#04060D;overflow:hidden;font-family:\'Plus Jakarta Sans\',Arial,sans-serif;">' +
        '<canvas id="k5-canvas" width="1920" height="1080" style="width:100%;height:100%;display:block;"></canvas>' +
        '<div style="position:absolute;top:16px;left:24px;right:24px;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:space-between;justify-content:space-between;pointer-events:none;z-index:5;">' +
          '<div id="k5-hud-left" style="background:rgba(8,12,24,0.86);border:3px solid rgba(255,255,255,0.24);border-radius:18px;padding:10px 22px;font-size:26px;font-weight:900;color:#FFF;">' + title + '</div>' +
          '<div id="k5-hud-mid" style="background:rgba(8,12,24,0.88);border:3px solid #FACC15;border-radius:18px;padding:10px 26px;font-size:28px;font-weight:900;color:#FACC15;">⭐ 0</div>' +
          '<div id="k5-hud-right" style="background:rgba(8,12,24,0.86);border:3px solid rgba(56,189,248,0.5);border-radius:18px;padding:10px 22px;font-size:24px;font-weight:900;color:#38BDF8;">❤️❤️❤️</div>' +
        '</div>' +
        '<div style="position:absolute;bottom:14px;left:50%;-webkit-transform:translateX(-50%);transform:translateX(-50%);background:rgba(8,12,24,0.78);border:2px solid rgba(255,255,255,0.18);border-radius:14px;padding:6px 22px;font-size:19px;font-weight:800;color:#E2E8F0;pointer-events:none;z-index:5;white-space:nowrap;">' + hintText + '</div>' +
        '<div id="k5-overlay" style="display:none;position:absolute;top:0;left:0;right:0;bottom:0;width:100%;height:100%;background:rgba(4,7,18,0.88);z-index:20;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;"></div>' +
      '</div>';
    return {
      canvas: scr.querySelector('#k5-canvas'),
      hudLeft: scr.querySelector('#k5-hud-left'),
      hudMid: scr.querySelector('#k5-hud-mid'),
      hudRight: scr.querySelector('#k5-hud-right'),
      overlay: scr.querySelector('#k5-overlay')
    };
  }

  function showResultOverlay(ui, opts) {
    sfx(opts.won ? 'win' : 'wrong', 1.0);
    if (opts.won && opts.gameId && opts.level) {
      saveProgress(opts.gameId, opts.level, opts.stars || 3);
    }
    var focusIdx = 0;
    var btns = opts.won && opts.level < 5
      ? [{ id: 'next', label: 'Nivel ' + (opts.level + 1) + ' ➔', primary: true }, { id: 'retry', label: 'Repetir' }, { id: 'menu', label: 'Personajes' }]
      : [{ id: 'retry', label: '¡Jugar otra vez!', primary: true }, { id: 'menu', label: 'Personajes' }, { id: 'exit', label: 'Salir' }];

    function drawOv() {
      var stStr = '';
      for (var i = 0; i < 3; i++) stStr += i < (opts.stars || 0) ? '⭐' : '☆';
      var bHtml = '';
      for (var b = 0; b < btns.length; b++) {
        var f = (b === focusIdx);
        bHtml += '<button type="button" data-ov="' + b + '" style="padding:18px 34px;border-radius:18px;font-size:25px;font-weight:900;cursor:pointer;color:#fff;background:' + (btns[b].primary ? '#16A34A' : '#1E293B') + ';border:4px solid ' + (f ? '#FACC15' : 'rgba(255,255,255,0.28)') + ';transform:' + (f ? 'scale(1.07)' : 'scale(1)') + ';box-shadow:' + (f ? '0 0 28px rgba(250,204,21,0.55)' : 'none') + ';">' + btns[b].label + '</button>';
      }
      ui.overlay.style.display = 'flex';
      ui.overlay.innerHTML =
        '<div style="background:linear-gradient(155deg,#1E1B4B,#0F172A);border:5px solid #FACC15;border-radius:32px;padding:40px 58px;text-align:center;max-width:860px;box-shadow:0 24px 60px rgba(0,0,0,0.75);">' +
          '<img src="/tv/assets/sprites/' + (opts.won ? 'trophy' : 'star') + '.png" width="132" height="132" style="width:132px;height:132px;object-fit:contain;margin-bottom:10px;" />' +
          '<div style="font-size:48px;font-weight:900;color:' + (opts.won ? '#FACC15' : '#FB7185') + ';">' + opts.title + '</div>' +
          '<div style="font-size:44px;margin:10px 0;">' + stStr + '</div>' +
          '<div style="font-size:26px;font-weight:800;color:#E2E8F0;margin-bottom:28px;">' + opts.summary + '</div>' +
          '<div style="display:flex;gap:18px;justify-content:center;">' + bHtml + '</div>' +
        '</div>';
      var els = ui.overlay.querySelectorAll('[data-ov]');
      for (var k = 0; k < els.length; k++) {
        (function (el, idx) {
          el.onclick = function () { trigger(idx); };
        })(els[k], k);
      }
    }
    function trigger(idx) {
      sfx('click', 0.85);
      var id = btns[idx].id;
      if (id === 'next' && opts.onNext) opts.onNext();
      else if (id === 'retry' && opts.onRetry) opts.onRetry();
      else if (id === 'menu' && opts.onMenu) opts.onMenu();
      else closeTvGame();
    }
    drawOv();
    tvGameKeyHandler = function (e, code) {
      if (code === 37 || code === 21) { if (e.preventDefault) e.preventDefault(); focusIdx = (focusIdx + btns.length - 1) % btns.length; sfx('click', 0.7); drawOv(); return true; }
      if (code === 39 || code === 22) { if (e.preventDefault) e.preventDefault(); focusIdx = (focusIdx + 1) % btns.length; sfx('click', 0.7); drawOv(); return true; }
      if (code === 13 || code === 23 || code === 66 || code === 32) { if (e.preventDefault) e.preventDefault(); trigger(focusIdx); return true; }
      return true;
    };
  }

  /* ==========================================================================
   * 1. SUPER KART TURBO GP (PSEUDO-3D MARIO KART PERSPECTIVE · 1920x1080)
   * ========================================================================== */
  function startKidsKartGame(scr) {
    preloadAll(['kart_red', 'car_sport', 'car_police', 'car_fire', 'car_taxi', 'coin', 'lightning', 'shield', 'fire', 'palm', 'pine', 'cactus', 'trophy', 'flag_check', 'boom']);
    var cfg = {
      id: 'kidskart',
      title: '🏎️ SUPER KART TURBO GP',
      subtitle: 'Carretera 3D estilo Mario Kart · Adelanta rivales, coge turbos y gana las 5 copas',
      bgAccent: '#7C2D12',
      heroSprite: 'kart_red',
      charLabel: 'Coche',
      themeLabel: 'Circuito',
      chars: [
        { name: 'Rayo F1', trait: 'Velocidad máxima', sprite: 'kart_red', speedBonus: 1.07 },
        { name: 'Turbo GT', trait: 'Giro súper ágil', sprite: 'car_sport', speedBonus: 1.03 },
        { name: 'Súper Poli', trait: 'Escudo extra', sprite: 'car_police', speedBonus: 1.0 },
        { name: 'Bombero Pro', trait: 'Nitro duradero', sprite: 'car_fire', speedBonus: 1.02 }
      ],
      themes: [
        { name: 'Playa Tropical', desc: 'Sol, palmeras y asfalto azul', iconSprite: 'palm', cardBg: 'linear-gradient(135deg,#0284C7,#0D9488)', skyTop: '#0EA5E9', skyBot: '#7DD3FC', grass1: '#16A34A', grass2: '#15803D', road1: '#334155', road2: '#1E293B', prop: 'palm' },
        { name: 'Alpes Nevados', desc: 'Pinos helados y curvas turbo', iconSprite: 'pine', cardBg: 'linear-gradient(135deg,#1D4ED8,#312E81)', skyTop: '#1E3A8A', skyBot: '#93C5FD', grass1: '#E2E8F0', grass2: '#CBD5E1', road1: '#475569', road2: '#334155', prop: 'pine' },
        { name: 'Cañón Volcán', desc: 'Desierto dorado y fuego', iconSprite: 'cactus', cardBg: 'linear-gradient(135deg,#B45309,#7C2D12)', skyTop: '#7C2D12', skyBot: '#F59E0B', grass1: '#D97706', grass2: '#B45309', road1: '#292524', road2: '#1C1917', prop: 'cactus' }
      ]
    };

    function runRace(sel) {
      stopKids5Active();
      startMusic(0.25);
      var ch = cfg.chars[sel.charIdx];
      var th = cfg.themes[sel.themeIdx];
      var lvl = sel.level;
      var ui = mountFullCanvas(scr, ch.name + ' · ' + th.name + ' · Copa ' + lvl, '◀ ▶ Conducir · OK / ▲ NITRO TURBO · Esquiva coches y coge monedas');
      var ctx = ui.canvas.getContext('2d');
      var W = 1920, H = 1080, HORIZON = 420;

      var playerX = 0; // -1 to 1
      var steer = 0;
      var keys = { left: false, right: false, nitro: false };
      var speed = 420;
      var maxSpeed = (720 + lvl * 75) * ch.speedBonus;
      var dist = 0;
      var goalDist = 14000 + lvl * 2800;
      var nitroFuel = 100;
      var nitroActive = 0;
      var shieldTime = 0;
      var invuln = 0;
      var coins = 0;
      var score = 0;
      var lives = 3;
      var shake = 0;
      var ended = false;
      var particles = [];
      var floats = [];

      // Track objects with world Z
      var objs = [];
      var rivalSprites = ['car_taxi', 'car_sport', 'car_police', 'car_fire'];
      for (var z = 900; z < goalDist; z += 420 - lvl * 25) {
        var r = Math.random();
        var lane = (Math.floor(Math.random() * 5) - 2) * 0.38;
        if (r < 0.44) {
          objs.push({ type: 'coin', z: z, lane: lane, hit: false });
          objs.push({ type: 'coin', z: z + 110, lane: lane, hit: false });
        } else if (r < 0.56) {
          objs.push({ type: 'turbo', z: z, lane: lane, hit: false });
        } else if (r < 0.64) {
          objs.push({ type: 'shield', z: z, lane: lane, hit: false });
        } else {
          objs.push({ type: 'rival', z: z, lane: lane, sprite: rivalSprites[Math.floor(Math.random() * rivalSprites.length)], spd: 210 + lvl * 28, hit: false });
        }
      }

      tvGameKeyHandler = function (e, code) {
        if (code === 37 || code === 21) { if (e.preventDefault) e.preventDefault(); keys.left = true; return true; }
        if (code === 39 || code === 22) { if (e.preventDefault) e.preventDefault(); keys.right = true; return true; }
        if (code === 38 || code === 19 || code === 13 || code === 23 || code === 32) {
          if (e.preventDefault) e.preventDefault();
          if (nitroFuel >= 25 && nitroActive <= 0) {
            nitroActive = 2.0;
            nitroFuel = Math.max(0, nitroFuel - 35);
            sfx('boost', 0.95);
            shake = 14;
            floats.push({ x: W / 2, y: H - 280, text: '⚡ ¡NITRO TURBO!', color: '#38BDF8', life: 0.9 });
          }
          return true;
        }
        return false;
      };
      tvGameKeyUpHandler = function (e, code) {
        if (code === 37 || code === 21) keys.left = false;
        if (code === 39 || code === 22) keys.right = false;
      };

      var lastTs = performance.now();
      function frame(now) {
        var dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        if (ended) return;

        var targetSteer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        steer += (targetSteer - steer) * Math.min(1, dt * 12);
        playerX += steer * dt * 1.95;

        // Gentle road curve force
        var curve = Math.sin(dist * 0.00055) * 0.75 + Math.cos(dist * 0.0011) * 0.35;
        playerX -= curve * dt * 0.24;
        if (playerX < -1.05) playerX = -1.05;
        if (playerX > 1.05) playerX = 1.05;

        if (nitroActive > 0) nitroActive -= dt;
        else nitroFuel = Math.min(100, nitroFuel + dt * 13);
        if (shieldTime > 0) shieldTime -= dt;
        if (invuln > 0) invuln -= dt;
        if (shake > 0) shake = Math.max(0, shake - dt * 36);

        var targetSpd = nitroActive > 0 ? maxSpeed * 1.48 : maxSpeed;
        if (Math.abs(playerX) > 0.92) targetSpd *= 0.72;
        speed += (targetSpd - speed) * Math.min(1, dt * 3.2);
        dist += speed * dt;
        score += Math.round(speed * dt * 0.05);

        // Move rivals & check collisions
        for (var i = 0; i < objs.length; i++) {
          var o = objs[i];
          if (o.type === 'rival') o.z += o.spd * dt;
          if (o.hit) continue;
          var dz = o.z - dist;
          if (dz > -65 && dz < 115 && Math.abs(o.lane - playerX) < 0.28) {
            o.hit = true;
            if (o.type === 'coin') {
              coins++; score += 120; nitroFuel = Math.min(100, nitroFuel + 10);
              sfx('coin', 0.9);
              spawnParticles(particles, W / 2 + playerX * 360, H - 180, '#FACC15', 14, 240);
              floats.push({ x: W / 2 + playerX * 320, y: H - 240, text: '+120', color: '#FACC15', life: 0.65 });
            } else if (o.type === 'turbo') {
              nitroActive = 2.6; score += 250;
              sfx('boost', 1.0); shake = 16;
              spawnParticles(particles, W / 2 + playerX * 360, H - 180, '#38BDF8', 22, 340);
              floats.push({ x: W / 2, y: H - 280, text: '⚡ ¡MEGA TURBO!', color: '#38BDF8', life: 0.9 });
            } else if (o.type === 'shield') {
              shieldTime = 7.0; score += 200;
              sfx('powerup', 0.95);
              floats.push({ x: W / 2, y: H - 280, text: '🛡️ ¡ESCUDO!', color: '#4ADE80', life: 0.9 });
            } else if (o.type === 'rival') {
              if (shieldTime > 0 || nitroActive > 0) {
                score += 300; sfx('explosion', 0.9); shake = 18;
                spawnParticles(particles, W / 2 + playerX * 360, H - 200, '#FB923C', 26, 380);
                floats.push({ x: W / 2, y: H - 260, text: '💥 ¡TURBO GOLPE +300!', color: '#FB923C', life: 0.9 });
              } else if (invuln <= 0) {
                lives--; invuln = 1.6; speed *= 0.42; shake = 26;
                sfx('explosion', 0.95);
                spawnParticles(particles, W / 2 + playerX * 360, H - 180, '#EF4444', 28, 360);
                floats.push({ x: W / 2, y: H - 260, text: '💥 ¡CHOQUE!', color: '#FB7185', life: 0.85 });
                if (lives <= 0) {
                  ended = true;
                  showResultOverlay(ui, {
                    won: false, stars: 1, title: '¡CARRERA TERMINADA!',
                    summary: 'Monedas: ' + coins + ' · Puntos: ' + score,
                    onRetry: function () { runRace(sel); },
                    onMenu: function () { renderSelectorScreen(scr, cfg, runRace); }
                  });
                  return;
                }
              }
            }
          }
        }

        if (dist >= goalDist) {
          ended = true;
          var stars = lives >= 3 ? 3 : (lives === 2 ? 2 : 1);
          showResultOverlay(ui, {
            won: true, gameId: cfg.id, level: lvl, stars: stars,
            title: '🏆 ¡CAMPEÓN DE LA COPA ' + lvl + '!',
            summary: 'Monedas: ' + coins + ' · Puntos totales: ' + (score + lives * 500),
            onNext: function () { runRace({ charIdx: sel.charIdx, themeIdx: sel.themeIdx, level: Math.min(5, lvl + 1) }); },
            onRetry: function () { runRace(sel); },
            onMenu: function () { renderSelectorScreen(scr, cfg, runRace); }
          });
          return;
        }

        // --- RENDER PSEUDO-3D MARIO KART ROAD ---
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

        // Sky gradient
        var skyG = ctx.createLinearGradient(0, 0, 0, HORIZON);
        skyG.addColorStop(0, th.skyTop);
        skyG.addColorStop(1, th.skyBot);
        ctx.fillStyle = skyG;
        ctx.fillRect(0, 0, W, HORIZON + 4);

        // Sun + Distant mountains
        drawSpr(ctx, 'sun', W * 0.82 - curve * 140, 145, 160, 160);
        ctx.fillStyle = 'rgba(15,23,42,0.28)';
        ctx.beginPath();
        ctx.moveTo(0, HORIZON);
        for (var mx = 0; mx <= W + 240; mx += 220) {
          var peak = 70 + Math.abs(Math.sin(mx * 0.008 + sel.themeIdx)) * 115;
          ctx.lineTo(mx - curve * 90, HORIZON - peak);
        }
        ctx.lineTo(W, HORIZON);
        ctx.closePath();
        ctx.fill();

        // Perspective Road Strips (36 slices for crisp 60 FPS on Tizen)
        var slices = 44;
        var roadH = H - HORIZON;
        for (var s = 0; s < slices; s++) {
          var p0 = s / slices;
          var p1 = (s + 1) / slices;
          var y0 = HORIZON + Math.pow(p0, 1.85) * roadH;
          var y1 = HORIZON + Math.pow(p1, 1.85) * roadH;
          var zWorld = dist + 240 / Math.max(0.03, p1);
          var stripe = Math.floor(zWorld / 140) % 2 === 0;

          // Grass bands
          ctx.fillStyle = stripe ? th.grass1 : th.grass2;
          ctx.fillRect(0, y0, W, y1 - y0 + 2);

          // Road center with curve & player offset
          var depth = Math.pow(1 - p1, 2);
          var cx = W / 2 + curve * 340 * depth - playerX * 420 * p1;
          var halfW = 90 + p1 * 760;

          // Red/White racing curbs
          ctx.fillStyle = stripe ? '#EF4444' : '#FFFFFF';
          ctx.fillRect(cx - halfW * 1.09, y0, halfW * 2.18, y1 - y0 + 2);

          // Asphalt
          ctx.fillStyle = stripe ? th.road1 : th.road2;
          ctx.fillRect(cx - halfW, y0, halfW * 2, y1 - y0 + 2);

          // Lane dashed markings
          if (stripe) {
            ctx.fillStyle = 'rgba(255,255,255,0.72)';
            var lw = Math.max(4, p1 * 18);
            ctx.fillRect(cx - halfW * 0.33 - lw / 2, y0, lw, y1 - y0 + 1);
            ctx.fillRect(cx + halfW * 0.33 - lw / 2, y0, lw, y1 - y0 + 1);
          }

          // Roadside giant 3D trees every 4 slices
          if (s % 5 === 2 && s > 4) {
            var tSize = 60 + p1 * 220;
            drawSpr(ctx, th.prop, cx - halfW * 1.38, y1 - tSize * 0.35, tSize, tSize);
            drawSpr(ctx, th.prop, cx + halfW * 1.38, y1 - tSize * 0.35, tSize, tSize);
          }
        }

        // Draw sorted world objects back-to-front
        var visible = [];
        for (var oi = 0; oi < objs.length; oi++) {
          var ob = objs[oi];
          if (ob.hit) continue;
          var dz2 = ob.z - dist;
          if (dz2 > 20 && dz2 < 3400) visible.push({ o: ob, dz: dz2 });
        }
        visible.sort(function (a, b) { return b.dz - a.dz; });
        for (var vi = 0; vi < visible.length; vi++) {
          var vo = visible[vi].o;
          var dzv = visible[vi].dz;
          var p = Math.min(1, 240 / (dzv + 200));
          var sy = HORIZON + Math.pow(p, 1.85) * roadH;
          var dDepth = Math.pow(1 - p, 2);
          var rcx = W / 2 + curve * 340 * dDepth - playerX * 420 * p;
          var rHalfW = 90 + p * 760;
          var sx = rcx + vo.lane * rHalfW * 0.78;
          var sz = (vo.type === 'rival' ? 240 : 145) * p + 26;
          if (vo.type === 'coin') drawSpr(ctx, 'coin', sx, sy - sz * 0.55, sz, sz, Math.sin(now * 0.008) * 0.2);
          else if (vo.type === 'turbo') drawSpr(ctx, 'lightning', sx, sy - sz * 0.55, sz * 1.15, sz * 1.15);
          else if (vo.type === 'shield') drawSpr(ctx, 'shield', sx, sy - sz * 0.55, sz * 1.1, sz * 1.1);
          else if (vo.type === 'rival') {
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath(); ctx.ellipse(sx, sy, sz * 0.45, sz * 0.14, 0, 0, Math.PI * 2); ctx.fill();
            drawSpr(ctx, vo.sprite, sx, sy - sz * 0.42, sz, sz);
          }
        }

        // Giant Player Kart (bottom center)
        var px = W / 2 + steer * 38;
        var py = H - 175 + Math.sin(now * 0.03) * (nitroActive > 0 ? 7 : 3);
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath(); ctx.ellipse(px, py + 76, 130, 32, 0, 0, Math.PI * 2); ctx.fill();
        if (nitroActive > 0) {
          drawSpr(ctx, 'fire', px - 42, py + 72, 92, 92);
          drawSpr(ctx, 'fire', px + 42, py + 72, 92, 92);
        }
        var blink = invuln > 0 && Math.floor(now / 80) % 2 === 0;
        drawSpr(ctx, ch.sprite, px, py, 240, 240, steer * 0.16, false, blink ? 0.45 : 1);
        if (shieldTime > 0) {
          ctx.strokeStyle = '#4ADE80';
          ctx.lineWidth = 9;
          ctx.beginPath(); ctx.arc(px, py, 138, 0, Math.PI * 2); ctx.stroke();
        }

        updateAndDrawParticles(ctx, particles, dt);
        drawFloatingTexts(ctx, floats, dt);
        ctx.restore();

        // Update HUD
        var pct = Math.min(100, Math.round((dist / goalDist) * 100));
        var kmh = Math.round(speed * 0.28);
        var hearts = ''; for (var h = 0; h < lives; h++) hearts += '❤️';
        ui.hudLeft.textContent = '🏁 ' + pct + '% · ' + kmh + ' km/h';
        ui.hudMid.textContent = '🪙 ' + coins + ' · ⭐ ' + score + ' · ⚡ ' + Math.round(nitroFuel) + '%';
        ui.hudRight.textContent = hearts || '💥';

        k5Raf = requestAnimationFrame(frame);
      }
      k5Raf = requestAnimationFrame(frame);
    }
    renderSelectorScreen(scr, cfg, runRace);
  }

  /* ==========================================================================
   * 2. DINO HÉROE AVENTURA (PLATAFORMAS ESTILO MARIO BROS · BLOQUES ? · 1920x1080)
   * ========================================================================== */
  function startKidsDinoGame(scr) {
    preloadAll(['dino', 'dino_green', 'dragon', 'unicorn', 'coin', 'star', 'crab', 'ghost', 'blowfish', 'castle', 'flag_check', 'palm', 'pine', 'volcano', 'sun', 'heart', 'mushroom', 'boom']);
    var cfg = {
      id: 'kidsdino',
      title: '🦖 DINO HÉROE AVENTURA',
      subtitle: 'Salta plataformas, rompe bloques sorpresa ? y pisa enemigos hasta el Castillo',
      bgAccent: '#14532D',
      heroSprite: 'dino',
      charLabel: 'Héroe',
      themeLabel: 'Mundo',
      chars: [
        { name: 'Rexy', trait: 'Salto gigante', sprite: 'dino', jumpMul: 1.07 },
        { name: 'Bronto', trait: 'Súper resistente', sprite: 'dino_green', jumpMul: 1.02 },
        { name: 'Draco', trait: 'Doble salto aéreo', sprite: 'dragon', jumpMul: 1.08 },
        { name: 'Uni Star', trait: 'Imán de monedas', sprite: 'unicorn', jumpMul: 1.04 }
      ],
      themes: [
        { name: 'Selva Jurásica', desc: 'Cielo azul y palmeras verdes', iconSprite: 'palm', cardBg: 'linear-gradient(135deg,#15803D,#0EA5E9)', sky1: '#0284C7', sky2: '#BAE6FD', ground: '#22C55E', dirt: '#78350F', prop: 'palm' },
        { name: 'Reino Helado', desc: 'Nieve brillante y pinos', iconSprite: 'pine', cardBg: 'linear-gradient(135deg,#1D4ED8,#38BDF8)', sky1: '#1E3A8A', sky2: '#E0F2FE', ground: '#E2E8F0', dirt: '#475569', prop: 'pine' },
        { name: 'Valle Volcán', desc: 'Atardecer épico y lava', iconSprite: 'volcano', cardBg: 'linear-gradient(135deg,#9A3412,#7C2D12)', sky1: '#450A0A', sky2: '#FB923C', ground: '#F59E0B', dirt: '#451A03', prop: 'volcano' }
      ]
    };

    function runPlatformer(sel) {
      stopKids5Active();
      startMusic(0.24);
      var ch = cfg.chars[sel.charIdx];
      var th = cfg.themes[sel.themeIdx];
      var lvl = sel.level;
      var ui = mountFullCanvas(scr, ch.name + ' · ' + th.name + ' · Nivel ' + lvl, 'OK / ▲ SALTAR (pulsa 2 veces = DOBLE SALTO) · Pisa enemigos y golpea bloques ?');
      var ctx = ui.canvas.getContext('2d');
      var W = 1920, H = 1080, GROUND_Y = 890;

      var speed = 420 + lvl * 45;
      var worldX = 0;
      var goalX = 7600 + lvl * 1800;
      var py = GROUND_Y - 75, vy = 0, jumps = 0;
      var score = 0, coins = 0, lives = 3, invuln = 0, shake = 0, ended = false;
      var particles = [], floats = [];

      // Build Mario-style level: ? blocks, elevated platforms, coins, enemies
      var blocks = [];
      var pickups = [];
      var enemies = [];
      var enemySprs = ['crab', 'ghost', 'blowfish'];
      for (var bx = 750; bx < goalX - 500; bx += 540) {
        if (Math.random() < 0.72) {
          var by = 600 - (Math.random() < 0.4 ? 100 : 0);
          blocks.push({ x: bx, y: by, w: 96, h: 96, used: false, bump: 0 });
          if (Math.random() < 0.5) blocks.push({ x: bx + 104, y: by, w: 96, h: 96, used: false, bump: 0 });
          pickups.push({ x: bx + 48, y: by - 95, sprite: 'coin', hit: false });
        }
        // Coin arc
        for (var c = 0; c < 3; c++) {
          pickups.push({ x: bx + 260 + c * 74, y: GROUND_Y - 125 - Math.sin((c / 2) * Math.PI) * 90, sprite: 'coin', hit: false });
        }
        enemies.push({
          x: bx + 320, y: GROUND_Y - 58,
          vx: -(60 + lvl * 18),
          sprite: enemySprs[Math.floor(Math.random() * enemySprs.length)],
          dead: false
        });
      }

      function doJump() {
        if (jumps < 2) {
          vy = -(960 * ch.jumpMul) * (jumps === 1 ? 0.88 : 1);
          jumps++;
          sfx('jump', 0.92);
          spawnParticles(particles, 340, py + 60, '#FFFFFF', 10, 180);
        }
      }

      tvGameKeyHandler = function (e, code) {
        if (code === 38 || code === 19 || code === 13 || code === 23 || code === 32) {
          if (e.preventDefault) e.preventDefault();
          doJump();
          return true;
        }
        return false;
      };

      var lastTs = performance.now();
      function frame(now) {
        var dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        if (ended) return;

        worldX += speed * dt;
        vy += 2400 * dt;
        py += vy * dt;
        if (py >= GROUND_Y - 75) {
          py = GROUND_Y - 75;
          vy = 0;
          jumps = 0;
        }
        if (invuln > 0) invuln -= dt;
        if (shake > 0) shake = Math.max(0, shake - dt * 35);

        var heroScreenX = 340;
        var heroWorldX = worldX + heroScreenX;

        // Check ? blocks (headbutt from below OR stand on top!)
        for (var i = 0; i < blocks.length; i++) {
          var bl = blocks[i];
          if (bl.bump > 0) bl.bump = Math.max(0, bl.bump - dt * 140);
          var sx = bl.x - worldX;
          if (sx < -150 || sx > W + 150) continue;
          var overlapX = Math.abs(heroWorldX - (bl.x + bl.w / 2)) < 78;
          if (overlapX) {
            // Land on top
            if (vy >= 0 && py + 72 >= bl.y && py + 72 <= bl.y + 42) {
              py = bl.y - 72;
              vy = 0;
              jumps = 0;
            } else if (vy < 0 && py - 60 <= bl.y + bl.h && py - 60 >= bl.y + 20) {
              // Headbutt!
              vy = 180;
              bl.bump = 26;
              if (!bl.used) {
                bl.used = true;
                coins += 3; score += 300;
                sfx('powerup', 0.95);
                spawnParticles(particles, sx + bl.w / 2, bl.y, '#FACC15', 22, 320);
                floats.push({ x: sx + bl.w / 2, y: bl.y - 30, text: '⭐ +300!', color: '#FACC15', life: 0.9 });
              } else {
                sfx('click', 0.8);
              }
            }
          }
        }

        // Check coins
        for (var ci = 0; ci < pickups.length; ci++) {
          var pk = pickups[ci];
          if (pk.hit) continue;
          var dx = pk.x - heroWorldX;
          var dy = pk.y - py;
          if (dx * dx + dy * dy < 95 * 95) {
            pk.hit = true;
            coins++; score += 100;
            sfx('coin', 0.9);
            spawnParticles(particles, pk.x - worldX, pk.y, '#FACC15', 10, 220);
          }
        }

        // Check enemies (stomp from above OR hurt!)
        for (var ei = 0; ei < enemies.length; ei++) {
          var en = enemies[ei];
          if (en.dead) continue;
          en.x += en.vx * dt;
          var ex = en.x - worldX;
          if (ex < -160 || ex > W + 160) continue;
          if (Math.abs(ex - heroScreenX) < 88 && Math.abs(en.y - py) < 88) {
            if (vy > 80 && py < en.y - 12) {
              // STOMP!
              en.dead = true;
              vy = -720;
              jumps = 1;
              score += 250;
              sfx('explosion', 0.85);
              shake = 12;
              spawnParticles(particles, ex, en.y, '#4ADE80', 20, 300);
              floats.push({ x: ex, y: en.y - 40, text: '👟 ¡APLASTADO +250!', color: '#4ADE80', life: 0.85 });
            } else if (invuln <= 0) {
              lives--; invuln = 1.6; shake = 24;
              sfx('wrong', 0.95);
              spawnParticles(particles, heroScreenX, py, '#EF4444', 22, 300);
              if (lives <= 0) {
                ended = true;
                showResultOverlay(ui, {
                  won: false, stars: 1, title: '¡OH NO! INTÉNTALO OTRA VEZ',
                  summary: 'Monedas: ' + coins + ' · Puntos: ' + score,
                  onRetry: function () { runPlatformer(sel); },
                  onMenu: function () { renderSelectorScreen(scr, cfg, runPlatformer); }
                });
                return;
              }
            }
          }
        }

        // Goal Castle reached!
        if (heroWorldX >= goalX) {
          ended = true;
          var stars = lives >= 3 ? 3 : (lives === 2 ? 2 : 1);
          showResultOverlay(ui, {
            won: true, gameId: cfg.id, level: lvl, stars: stars,
            title: '🏰 ¡CASTILLO CONQUISTADO!',
            summary: 'Nivel ' + lvl + ' completado · Monedas: ' + coins + ' · Puntos: ' + (score + 500),
            onNext: function () { runPlatformer({ charIdx: sel.charIdx, themeIdx: sel.themeIdx, level: Math.min(5, lvl + 1) }); },
            onRetry: function () { runPlatformer(sel); },
            onMenu: function () { renderSelectorScreen(scr, cfg, runPlatformer); }
          });
          return;
        }

        // --- DRAW PARALLAX WORLD ---
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

        var skyG = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
        skyG.addColorStop(0, th.sky1);
        skyG.addColorStop(1, th.sky2);
        ctx.fillStyle = skyG;
        ctx.fillRect(0, 0, W, GROUND_Y);

        drawSpr(ctx, 'sun', 1620, 175, 175, 175);

        // Soft parallax clouds
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        for (var cl = 0; cl < 6; cl++) {
          var cx = ((cl * 440 - worldX * 0.15) % (W + 300) + (W + 300)) % (W + 300) - 150;
          var cy = 150 + (cl % 3) * 85;
          ctx.beginPath();
          ctx.arc(cx, cy, 48, 0, Math.PI * 2);
          ctx.arc(cx + 46, cy - 12, 58, 0, Math.PI * 2);
          ctx.arc(cx + 96, cy, 46, 0, Math.PI * 2);
          ctx.fill();
        }

        // Parallax background trees/volcanoes
        for (var tr = 0; tr < 7; tr++) {
          var tx = ((tr * 360 - worldX * 0.45) % (W + 320) + (W + 320)) % (W + 320) - 160;
          drawSpr(ctx, th.prop, tx, GROUND_Y - 120, 230, 230);
        }

        // Ground & Brick pattern
        ctx.fillStyle = th.dirt;
        ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
        ctx.fillStyle = th.ground;
        ctx.fillRect(0, GROUND_Y, W, 38);
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        var tileOff = -(worldX % 120);
        for (var gx = tileOff; gx < W + 120; gx += 120) {
          ctx.fillRect(gx, GROUND_Y + 38, 6, H - GROUND_Y);
        }

        // ? Surprise Blocks
        for (var bi = 0; bi < blocks.length; bi++) {
          var b = blocks[bi];
          var bsx = b.x - worldX;
          if (bsx < -120 || bsx > W + 120) continue;
          var bsy = b.y - b.bump;
          ctx.fillStyle = b.used ? '#64748B' : '#F59E0B';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 6;
          drawRoundRect(ctx, bsx, bsy, b.w, b.h, 18);
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#FFF';
          ctx.font = '900 58px Arial,sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(b.used ? '✓' : '?', bsx + b.w / 2, bsy + 68);
        }

        // Spinning 3D Coins
        for (var pki = 0; pki < pickups.length; pki++) {
          var p2 = pickups[pki];
          if (p2.hit) continue;
          var psx = p2.x - worldX;
          if (psx < -100 || psx > W + 100) continue;
          drawSpr(ctx, 'coin', psx, p2.y + Math.sin(now * 0.007 + pki) * 12, 82, 82);
        }

        // Enemies
        for (var eni = 0; eni < enemies.length; eni++) {
          var e2 = enemies[eni];
          if (e2.dead) continue;
          var esx = e2.x - worldX;
          if (esx < -140 || esx > W + 140) continue;
          drawSpr(ctx, e2.sprite, esx, e2.y + Math.sin(now * 0.012 + eni) * 8, 122, 122);
        }

        // Finish Castle
        var castleX = goalX - worldX;
        if (castleX < W + 400) {
          drawSpr(ctx, 'castle', castleX + 120, GROUND_Y - 190, 400, 400);
          drawSpr(ctx, 'flag_check', castleX - 80, GROUND_Y - 140, 150, 150);
        }

        // Giant Animated Hero Sprite (running bob + jump tilt)
        var runBob = py >= GROUND_Y - 76 ? Math.abs(Math.sin(now * 0.018)) * 18 : 0;
        var heroRot = py < GROUND_Y - 76 ? (vy < 0 ? -0.18 : 0.14) : Math.sin(now * 0.018) * 0.08;
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.beginPath(); ctx.ellipse(heroScreenX, GROUND_Y + 4, 64, 18, 0, 0, Math.PI * 2); ctx.fill();
        var hBlink = invuln > 0 && Math.floor(now / 80) % 2 === 0;
        drawSpr(ctx, ch.sprite, heroScreenX, py - runBob, 162, 162, heroRot, true, hBlink ? 0.45 : 1);

        updateAndDrawParticles(ctx, particles, dt);
        drawFloatingTexts(ctx, floats, dt);
        ctx.restore();

        var pct = Math.min(100, Math.round((heroWorldX / goalX) * 100));
        var hrt = ''; for (var hi = 0; hi < lives; hi++) hrt += '❤️';
        ui.hudLeft.textContent = '🏰 Meta: ' + pct + '%';
        ui.hudMid.textContent = '🪙 ' + coins + ' · ⭐ ' + score;
        ui.hudRight.textContent = hrt || '💥';

        k5Raf = requestAnimationFrame(frame);
      }
      k5Raf = requestAnimationFrame(frame);
    }
    renderSelectorScreen(scr, cfg, runPlatformer);
  }

  /* ==========================================================================
   * 3. SUBMARINO TESORO MARINO (OCÉANO GIGANTE + IMÁN + JEFE PULPO · 1920x1080)
   * ========================================================================== */
  function startKidsOceanGame(scr) {
    preloadAll(['sub', 'dolphin', 'whale', 'turtle', 'shark', 'octopus', 'blowfish', 'fish', 'gem', 'coin', 'magnet', 'shield', 'bomb', 'boom', 'trophy']);
    var cfg = {
      id: 'kidsocean',
      title: '🐠 SUBMARINO TESORO MARINO',
      subtitle: 'Recoge diamantes gigantes, esquiva tiburones y vence al Pulpo del Tesoro',
      bgAccent: '#0C4A6E',
      heroSprite: 'dolphin',
      charLabel: 'Explorador',
      themeLabel: 'Océano',
      chars: [
        { name: 'Delfín Azul', trait: 'Nado súper rápido', sprite: 'dolphin', spd: 1.1 },
        { name: 'Barco Turbo', trait: 'Escudo duradero', sprite: 'sub', spd: 1.0 },
        { name: 'Ballena Rey', trait: 'Imán gigante', sprite: 'whale', spd: 1.02 },
        { name: 'Tortuga Ninja', trait: 'Giro ágil', sprite: 'turtle', spd: 1.06 }
      ],
      themes: [
        { name: 'Arrecife Coral', desc: 'Aguas turquesas y luz solar', iconSprite: 'fish', cardBg: 'linear-gradient(135deg,#0284C7,#06B6D4)', c1: '#0369A1', c2: '#082F49' },
        { name: 'Laguna Esmeralda', desc: 'Tesoros hundidos brillantes', iconSprite: 'gem', cardBg: 'linear-gradient(135deg,#059669,#0F766E)', c1: '#0F766E', c2: '#042F2E' },
        { name: 'Abismo Kraken', desc: 'Aguas profundas y jefe pulpo', iconSprite: 'octopus', cardBg: 'linear-gradient(135deg,#312E81,#1E1B4B)', c1: '#1E1B4B', c2: '#030712' }
      ]
    };

    function runOcean(sel) {
      stopKids5Active();
      startMusic(0.22);
      var ch = cfg.chars[sel.charIdx];
      var th = cfg.themes[sel.themeIdx];
      var lvl = sel.level;
      var ui = mountFullCanvas(scr, ch.name + ' · ' + th.name + ' · Nivel ' + lvl, '▲ ▼ ◀ ▶ Nadar por todo el océano · Coge diamantes, imanes y escudos');
      var ctx = ui.canvas.getContext('2d');
      var W = 1920, H = 1080;

      var px = 320, py = H / 2;
      var keys = { up: false, down: false, left: false, right: false };
      var score = 0, gems = 0, goalGems = 12 + lvl * 5, lives = 3, invuln = 0, magnetTime = 0, shieldTime = 0, shake = 0, ended = false;
      var items = [], bubbles = [], particles = [], floats = [];
      var spawnT = 0;

      for (var b = 0; b < 24; b++) bubbles.push({ x: Math.random() * W, y: Math.random() * H, r: 8 + Math.random() * 18, spd: 55 + Math.random() * 90 });

      tvGameKeyHandler = function (e, code) {
        if (code === 38 || code === 19) { if (e.preventDefault) e.preventDefault(); keys.up = true; return true; }
        if (code === 40 || code === 20) { if (e.preventDefault) e.preventDefault(); keys.down = true; return true; }
        if (code === 37 || code === 21) { if (e.preventDefault) e.preventDefault(); keys.left = true; return true; }
        if (code === 39 || code === 22) { if (e.preventDefault) e.preventDefault(); keys.right = true; return true; }
        return false;
      };
      tvGameKeyUpHandler = function (e, code) {
        if (code === 38 || code === 19) keys.up = false;
        if (code === 40 || code === 20) keys.down = false;
        if (code === 37 || code === 21) keys.left = false;
        if (code === 39 || code === 22) keys.right = false;
      };

      var lastTs = performance.now();
      function frame(now) {
        var dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        if (ended) return;

        var mv = 640 * ch.spd;
        if (keys.up) py -= mv * dt;
        if (keys.down) py += mv * dt;
        if (keys.left) px -= mv * dt;
        if (keys.right) px += mv * dt;
        px = Math.max(120, Math.min(W - 140, px));
        py = Math.max(130, Math.min(H - 130, py));

        if (invuln > 0) invuln -= dt;
        if (magnetTime > 0) magnetTime -= dt;
        if (shieldTime > 0) shieldTime -= dt;
        if (shake > 0) shake = Math.max(0, shake - dt * 36);

        spawnT -= dt;
        if (spawnT <= 0) {
          spawnT = Math.max(0.38, 0.88 - lvl * 0.09);
          var r = Math.random();
          var y = 140 + Math.random() * (H - 280);
          if (r < 0.48) items.push({ type: 'gem', sprite: Math.random() < 0.55 ? 'gem' : 'coin', x: W + 90, y: y, vx: -(340 + lvl * 40), sz: 96 });
          else if (r < 0.56) items.push({ type: 'magnet', sprite: 'magnet', x: W + 90, y: y, vx: -360, sz: 96 });
          else if (r < 0.63) items.push({ type: 'shield', sprite: 'shield', x: W + 90, y: y, vx: -360, sz: 96 });
          else {
            var badSpr = (lvl >= 4 && Math.random() < 0.35) ? 'octopus' : (Math.random() < 0.55 ? 'shark' : 'blowfish');
            items.push({ type: 'hazard', sprite: badSpr, x: W + 120, y: y, vx: -(390 + lvl * 58), sz: badSpr === 'octopus' ? 168 : 138, waveOff: Math.random() * 6 });
          }
        }

        for (var i = items.length - 1; i >= 0; i--) {
          var it = items[i];
          it.x += it.vx * dt;
          if (it.type === 'hazard') it.y += Math.sin(now * 0.005 + (it.waveOff || 0)) * 120 * dt;
          if (magnetTime > 0 && it.type === 'gem') {
            var dxm = px - it.x, dym = py - it.y;
            var dm = Math.sqrt(dxm * dxm + dym * dym) || 1;
            if (dm < 540) { it.x += (dxm / dm) * 680 * dt; it.y += (dym / dm) * 680 * dt; }
          }
          if (it.x < -180) { items.splice(i, 1); continue; }
          var dx = it.x - px, dy = it.y - py;
          if (dx * dx + dy * dy < Math.pow((it.sz * 0.45) + 64, 2)) {
            items.splice(i, 1);
            if (it.type === 'gem') {
              gems++; score += 150; sfx('coin', 0.9);
              spawnParticles(particles, px, py, '#38BDF8', 14, 260);
              floats.push({ x: px, y: py - 70, text: '💎 +150', color: '#38BDF8', life: 0.7 });
              if (gems >= goalGems) {
                ended = true;
                showResultOverlay(ui, {
                  won: true, gameId: cfg.id, level: lvl, stars: lives >= 3 ? 3 : (lives === 2 ? 2 : 1),
                  title: '💎 ¡TESORO MARINO COMPLETADO!',
                  summary: 'Diamantes: ' + gems + ' · Puntos: ' + (score + lives * 300),
                  onNext: function () { runOcean({ charIdx: sel.charIdx, themeIdx: sel.themeIdx, level: Math.min(5, lvl + 1) }); },
                  onRetry: function () { runOcean(sel); },
                  onMenu: function () { renderSelectorScreen(scr, cfg, runOcean); }
                });
                return;
              }
            } else if (it.type === 'magnet') {
              magnetTime = 8.0; sfx('powerup', 0.95);
              floats.push({ x: px, y: py - 70, text: '🧲 ¡IMÁN ACTIVO!', color: '#FACC15', life: 0.9 });
            } else if (it.type === 'shield') {
              shieldTime = 7.5; sfx('powerup', 0.95);
              floats.push({ x: px, y: py - 70, text: '🛡️ ¡BURBUJA ESCUDO!', color: '#4ADE80', life: 0.9 });
            } else if (it.type === 'hazard') {
              if (shieldTime > 0) {
                score += 250; sfx('splash', 0.95); shake = 12;
                spawnParticles(particles, it.x, it.y, '#4ADE80', 22, 320);
                floats.push({ x: px, y: py - 70, text: '🛡️ ¡REBOTADO +250!', color: '#4ADE80', life: 0.85 });
              } else if (invuln <= 0) {
                lives--; invuln = 1.6; shake = 22; sfx('wrong', 0.95);
                spawnParticles(particles, px, py, '#FB7185', 22, 300);
                if (lives <= 0) {
                  ended = true;
                  showResultOverlay(ui, {
                    won: false, stars: 1, title: '🦈 ¡ATRAPADO EN EL OCÉANO!',
                    summary: 'Diamantes: ' + gems + '/' + goalGems + ' · Puntos: ' + score,
                    onRetry: function () { runOcean(sel); },
                    onMenu: function () { renderSelectorScreen(scr, cfg, runOcean); }
                  });
                  return;
                }
              }
            }
          }
        }

        // Render deep ocean
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        var bg = ctx.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, th.c1); bg.addColorStop(1, th.c2);
        ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

        // Light rays from surface
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        for (var ry = 0; ry < 5; ry++) {
          ctx.beginPath();
          ctx.moveTo(200 + ry * 380, 0);
          ctx.lineTo(360 + ry * 380, 0);
          ctx.lineTo(140 + ry * 380 + Math.sin(now * 0.001 + ry) * 60, H);
          ctx.lineTo(-40 + ry * 380 + Math.sin(now * 0.001 + ry) * 60, H);
          ctx.closePath(); ctx.fill();
        }

        // Bubbles
        ctx.strokeStyle = 'rgba(186,230,253,0.45)'; ctx.lineWidth = 3;
        for (var bi = 0; bi < bubbles.length; bi++) {
          var bb = bubbles[bi];
          bb.y -= bb.spd * dt;
          if (bb.y < -30) { bb.y = H + 30; bb.x = Math.random() * W; }
          ctx.beginPath(); ctx.arc(bb.x, bb.y, bb.r, 0, Math.PI * 2); ctx.stroke();
        }

        // Items & Hazards
        for (var j = 0; j < items.length; j++) {
          var o = items[j];
          drawSpr(ctx, o.sprite, o.x, o.y, o.sz, o.sz, o.type === 'gem' ? Math.sin(now * 0.007 + j) * 0.15 : 0);
        }

        // Giant Player
        var blink = invuln > 0 && Math.floor(now / 80) % 2 === 0;
        drawSpr(ctx, ch.sprite, px, py + Math.sin(now * 0.009) * 8, 170, 170, 0, true, blink ? 0.45 : 1);
        if (shieldTime > 0) {
          ctx.strokeStyle = '#4ADE80'; ctx.lineWidth = 8;
          ctx.beginPath(); ctx.arc(px, py, 102, 0, Math.PI * 2); ctx.stroke();
        }
        if (magnetTime > 0) {
          ctx.strokeStyle = '#FACC15'; ctx.lineWidth = 5; ctx.setLineDash([14, 10]);
          ctx.beginPath(); ctx.arc(px, py, 130, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
        }

        updateAndDrawParticles(ctx, particles, dt);
        drawFloatingTexts(ctx, floats, dt);
        ctx.restore();

        var hrt = ''; for (var hi = 0; hi < lives; hi++) hrt += '❤️';
        ui.hudLeft.textContent = '💎 ' + gems + ' / ' + goalGems;
        ui.hudMid.textContent = '⭐ ' + score + (magnetTime > 0 ? ' · 🧲' : '') + (shieldTime > 0 ? ' · 🛡️' : '');
        ui.hudRight.textContent = hrt || '💥';
        k5Raf = requestAnimationFrame(frame);
      }
      k5Raf = requestAnimationFrame(frame);
    }
    renderSelectorScreen(scr, cfg, runOcean);
  }

  /* ==========================================================================
   * 4. PATRULLA GALÁCTICA ARCADE (TRIPLE LÁSER + NAVE NODRIZA JEFE · 1920x1080)
   * ========================================================================== */
  function startKidsSpaceGame(scr) {
    preloadAll(['rocket', 'ufo', 'robot', 'dragon', 'alien', 'alien_green', 'lightning', 'shield', 'boom', 'star', 'trophy']);
    var cfg = {
      id: 'kidsspace',
      title: '🚀 PATRULLA GALÁCTICA ARCADE',
      subtitle: 'Disparo láser automático + súper bombas · Vence oleadas alienígenas y a la Nave Jefe',
      bgAccent: '#3B0764',
      heroSprite: 'rocket',
      charLabel: 'Nave',
      themeLabel: 'Galaxia',
      chars: [
        { name: 'Cohete Nova', trait: 'Láser rápido', sprite: 'rocket', fireRate: 0.16 },
        { name: 'Platillo X', trait: 'Doble disparo inicial', sprite: 'ufo', fireRate: 0.21 },
        { name: 'AstroBot', trait: 'Escudo reforzado', sprite: 'robot', fireRate: 0.19 },
        { name: 'Dragón Solar', trait: 'Bola de fuego', sprite: 'dragon', fireRate: 0.18 }
      ],
      themes: [
        { name: 'Nebulosa Violeta', desc: 'Estrellas doradas y planetas', iconSprite: 'star', cardBg: 'linear-gradient(135deg,#581C87,#1E1B4B)', bg1: '#1E1B4B', bg2: '#040610' },
        { name: 'Galaxia Cian', desc: 'Tormenta de energía azul', iconSprite: 'lightning', cardBg: 'linear-gradient(135deg,#0C4A6E,#1E3A8A)', bg1: '#0C4A6E', bg2: '#020617' },
        { name: 'Sector Rojo Boss', desc: 'Invasión alienígena épica', iconSprite: 'alien', cardBg: 'linear-gradient(135deg,#7F1D1D,#3B0764)', bg1: '#450A0A', bg2: '#090514' }
      ]
    };

    function runSpace(sel) {
      stopKids5Active();
      startMusic(0.25);
      var ch = cfg.chars[sel.charIdx];
      var th = cfg.themes[sel.themeIdx];
      var lvl = sel.level;
      var ui = mountFullCanvas(scr, ch.name + ' · ' + th.name + ' · Nivel ' + lvl, '◀ ▶ ▲ ▼ Mover Nave · Disparo automático · OK MEGA RAYO');
      var ctx = ui.canvas.getContext('2d');
      var W = 1920, H = 1080;

      var px = W / 2, py = H - 170;
      var keys = { left: false, right: false, up: false, down: false };
      var bullets = [], enemies = [], powerups = [], booms = [], particles = [], floats = [];
      var starsBg = [];
      for (var s = 0; s < 90; s++) starsBg.push({ x: Math.random() * W, y: Math.random() * H, r: 2 + Math.random() * 4, spd: 120 + Math.random() * 260 });

      var score = 0, kills = 0, targetKills = 16 + lvl * 6, lives = 3, invuln = 0, tripleTime = sel.charIdx === 1 ? 8 : 0, shieldTime = 0, fireCd = 0, spawnCd = 0.5, shake = 0, ended = false;
      var boss = null;

      tvGameKeyHandler = function (e, code) {
        if (code === 37 || code === 21) { if (e.preventDefault) e.preventDefault(); keys.left = true; return true; }
        if (code === 39 || code === 22) { if (e.preventDefault) e.preventDefault(); keys.right = true; return true; }
        if (code === 38 || code === 19) { if (e.preventDefault) e.preventDefault(); keys.up = true; return true; }
        if (code === 40 || code === 20) { if (e.preventDefault) e.preventDefault(); keys.down = true; return true; }
        if (code === 13 || code === 23 || code === 32) {
          if (e.preventDefault) e.preventDefault();
          // Burst volley
          bullets.push({ x: px - 42, y: py - 70, vx: -120, vy: -1250 });
          bullets.push({ x: px, y: py - 85, vx: 0, vy: -1350 });
          bullets.push({ x: px + 42, y: py - 70, vx: 120, vy: -1250 });
          sfx('laser', 0.85);
          return true;
        }
        return false;
      };
      tvGameKeyUpHandler = function (e, code) {
        if (code === 37 || code === 21) keys.left = false;
        if (code === 39 || code === 22) keys.right = false;
        if (code === 38 || code === 19) keys.up = false;
        if (code === 40 || code === 20) keys.down = false;
      };

      var lastTs = performance.now();
      function frame(now) {
        var dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        if (ended) return;

        var mv = 760;
        if (keys.left) px -= mv * dt;
        if (keys.right) px += mv * dt;
        if (keys.up) py -= mv * dt;
        if (keys.down) py += mv * dt;
        px = Math.max(120, Math.min(W - 120, px));
        py = Math.max(220, Math.min(H - 120, py));

        if (invuln > 0) invuln -= dt;
        if (tripleTime > 0) tripleTime -= dt;
        if (shieldTime > 0) shieldTime -= dt;
        if (shake > 0) shake = Math.max(0, shake - dt * 36);

        // Auto-fire lasers
        fireCd -= dt;
        if (fireCd <= 0) {
          fireCd = ch.fireRate;
          if (tripleTime > 0) {
            bullets.push({ x: px - 36, y: py - 60, vx: -110, vy: -1280 });
            bullets.push({ x: px, y: py - 78, vx: 0, vy: -1340 });
            bullets.push({ x: px + 36, y: py - 60, vx: 110, vy: -1280 });
          } else {
            bullets.push({ x: px, y: py - 75, vx: 0, vy: -1320 });
          }
          sfx('laser', 0.45);
        }

        // Spawn alien waves OR Boss
        if (!boss && kills >= targetKills) {
          boss = { x: W / 2, y: 220, vx: 260 + lvl * 35, hp: 18 + lvl * 8, maxHp: 18 + lvl * 8 };
          sfx('powerup', 1.0);
          floats.push({ x: W / 2, y: 380, text: '👾 ¡NAVE NODRIZA JEFE!', color: '#FB7185', life: 1.4 });
        } else if (!boss) {
          spawnCd -= dt;
          if (spawnCd <= 0) {
            spawnCd = Math.max(0.45, 1.05 - lvl * 0.11);
            enemies.push({
              x: 160 + Math.random() * (W - 320), y: -90,
              vx: (Math.random() - 0.5) * 200, vy: 210 + lvl * 42,
              hp: lvl >= 3 && Math.random() < 0.35 ? 2 : 1,
              sprite: Math.random() < 0.5 ? 'alien' : 'alien_green'
            });
          }
        }

        // Update bullets
        for (var bi = bullets.length - 1; bi >= 0; bi--) {
          var b = bullets[bi];
          b.x += b.vx * dt; b.y += b.vy * dt;
          if (b.y < -40) { bullets.splice(bi, 1); continue; }
          var hit = false;
          for (var ei = enemies.length - 1; ei >= 0; ei--) {
            var en = enemies[ei];
            if (Math.abs(b.x - en.x) < 74 && Math.abs(b.y - en.y) < 74) {
              hit = true; en.hp--;
              if (en.hp <= 0) {
                enemies.splice(ei, 1);
                kills++; score += 150; sfx('explosion', 0.85); shake = 10;
                booms.push({ x: en.x, y: en.y, life: 0.32 });
                spawnParticles(particles, en.x, en.y, '#FACC15', 16, 300);
                if (Math.random() < 0.2) powerups.push({ x: en.x, y: en.y, type: Math.random() < 0.6 ? 'triple' : 'shield' });
              }
              break;
            }
          }
          if (!hit && boss && Math.abs(b.x - boss.x) < 150 && Math.abs(b.y - boss.y) < 120) {
            hit = true; boss.hp--; score += 80;
            spawnParticles(particles, b.x, b.y, '#38BDF8', 8, 220);
            if (boss.hp <= 0) {
              sfx('explosion', 1.0); shake = 28;
              ended = true;
              showResultOverlay(ui, {
                won: true, gameId: cfg.id, level: lvl, stars: lives >= 3 ? 3 : (lives === 2 ? 2 : 1),
                title: '🚀 ¡GALAXIA SALVADA!',
                summary: '¡Nave Nodriza derrotada! Puntos: ' + (score + 1000),
                onNext: function () { runSpace({ charIdx: sel.charIdx, themeIdx: sel.themeIdx, level: Math.min(5, lvl + 1) }); },
                onRetry: function () { runSpace(sel); },
                onMenu: function () { renderSelectorScreen(scr, cfg, runSpace); }
              });
              return;
            }
          }
          if (hit) bullets.splice(bi, 1);
        }

        // Update Boss
        if (boss) {
          boss.x += boss.vx * dt;
          if (boss.x < 220 || boss.x > W - 220) boss.vx = -boss.vx;
          spawnCd -= dt;
          if (spawnCd <= 0) {
            spawnCd = 1.1;
            enemies.push({ x: boss.x, y: boss.y + 90, vx: (px - boss.x) * 0.45, vy: 340 + lvl * 35, hp: 1, sprite: 'alien' });
          }
        }

        // Update Enemies & Powerups
        for (var e2i = enemies.length - 1; e2i >= 0; e2i--) {
          var e2 = enemies[e2i];
          e2.x += e2.vx * dt; e2.y += e2.vy * dt;
          if (e2.x < 90 || e2.x > W - 90) e2.vx = -e2.vx;
          if (e2.y > H + 100) { enemies.splice(e2i, 1); continue; }
          if (Math.abs(e2.x - px) < 96 && Math.abs(e2.y - py) < 96) {
            enemies.splice(e2i, 1);
            if (shieldTime > 0) {
              sfx('explosion', 0.85); score += 200; booms.push({ x: e2.x, y: e2.y, life: 0.3 });
            } else if (invuln <= 0) {
              lives--; invuln = 1.6; shake = 22; sfx('wrong', 0.95);
              if (lives <= 0) {
                ended = true;
                showResultOverlay(ui, {
                  won: false, stars: 1, title: '💥 ¡NAVE DAÑADA!',
                  summary: 'Aliens derrotados: ' + kills + ' · Puntos: ' + score,
                  onRetry: function () { runSpace(sel); },
                  onMenu: function () { renderSelectorScreen(scr, cfg, runSpace); }
                });
                return;
              }
            }
          }
        }

        for (var pi = powerups.length - 1; pi >= 0; pi--) {
          var pw = powerups[pi];
          pw.y += 260 * dt;
          if (pw.y > H + 80) { powerups.splice(pi, 1); continue; }
          if (Math.abs(pw.x - px) < 95 && Math.abs(pw.y - py) < 95) {
            powerups.splice(pi, 1); sfx('powerup', 0.95);
            if (pw.type === 'triple') { tripleTime = 10; floats.push({ x: px, y: py - 80, text: '⚡ ¡TRIPLE LÁSER!', color: '#38BDF8', life: 0.9 }); }
            else { shieldTime = 9; floats.push({ x: px, y: py - 80, text: '🛡️ ¡ESCUDO GALÁCTICO!', color: '#4ADE80', life: 0.9 }); }
          }
        }

        // Render Space
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        var bg = ctx.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, th.bg1); bg.addColorStop(1, th.bg2);
        ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

        ctx.fillStyle = '#FFFFFF';
        for (var si = 0; si < starsBg.length; si++) {
          var st = starsBg[si];
          st.y += st.spd * dt;
          if (st.y > H) { st.y = -10; st.x = Math.random() * W; }
          ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill();
        }

        // Lasers
        for (var bli = 0; bli < bullets.length; bli++) {
          var bl = bullets[bli];
          ctx.fillStyle = '#38BDF8';
          drawRoundRect(ctx, bl.x - 8, bl.y - 24, 16, 48, 8);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          drawRoundRect(ctx, bl.x - 4, bl.y - 20, 8, 36, 4);
          ctx.fill();
        }

        // Powerups
        for (var pwi = 0; pwi < powerups.length; pwi++) {
          var pwo = powerups[pwi];
          drawSpr(ctx, pwo.type === 'triple' ? 'lightning' : 'shield', pwo.x, pwo.y, 92, 92);
        }

        // Enemies
        for (var ej = 0; ej < enemies.length; ej++) {
          var eo = enemies[ej];
          drawSpr(ctx, eo.sprite, eo.x, eo.y, 126, 126, Math.sin(now * 0.008 + ej) * 0.14);
        }

        // Giant Mothership Boss
        if (boss) {
          drawSpr(ctx, 'ufo', boss.x, boss.y, 300, 300, Math.sin(now * 0.005) * 0.08);
          ctx.fillStyle = 'rgba(0,0,0,0.75)';
          drawRoundRect(ctx, boss.x - 160, boss.y - 160, 320, 26, 12); ctx.fill();
          ctx.fillStyle = '#EF4444';
          drawRoundRect(ctx, boss.x - 156, boss.y - 156, 312 * Math.max(0, boss.hp / boss.maxHp), 18, 9); ctx.fill();
        }

        // Explosions
        for (var bmi = booms.length - 1; bmi >= 0; bmi--) {
          var bm = booms[bmi];
          bm.life -= dt;
          if (bm.life <= 0) { booms.splice(bmi, 1); continue; }
          var bSz = 160 * (1.4 - bm.life * 2);
          drawSpr(ctx, 'boom', bm.x, bm.y, bSz, bSz, 0, false, bm.life * 3);
        }

        // Giant Player Ship
        var blink = invuln > 0 && Math.floor(now / 80) % 2 === 0;
        drawSpr(ctx, ch.sprite, px, py, 160, 160, ch.sprite === 'rocket' ? -Math.PI / 4 : 0, false, blink ? 0.45 : 1);
        if (shieldTime > 0) {
          ctx.strokeStyle = '#4ADE80'; ctx.lineWidth = 8;
          ctx.beginPath(); ctx.arc(px, py, 102, 0, Math.PI * 2); ctx.stroke();
        }

        updateAndDrawParticles(ctx, particles, dt);
        drawFloatingTexts(ctx, floats, dt);
        ctx.restore();

        var hrt = ''; for (var hi = 0; hi < lives; hi++) hrt += '❤️';
        ui.hudLeft.textContent = boss ? '👾 JEFE HP: ' + boss.hp : ('👾 ' + kills + ' / ' + targetKills);
        ui.hudMid.textContent = '⭐ ' + score + (tripleTime > 0 ? ' · ⚡×3' : '');
        ui.hudRight.textContent = hrt || '💥';
        k5Raf = requestAnimationFrame(frame);
      }
      k5Raf = requestAnimationFrame(frame);
    }
    renderSelectorScreen(scr, cfg, runSpace);
  }

  /* ==========================================================================
   * 5. MEMORIA SÚPER MUNDO (1P / 2P TURNOS · CARTAS 3D GIGANTES · 1920x1080)
   * ========================================================================== */
  function startKidsMemoryGame(scr) {
    preloadAll(['lion', 'dog', 'cat', 'panda', 'owl', 'tiger', 'fox', 'frog', 'rabbit', 'cow', 'pig', 'monkey', 'apple', 'banana', 'strawberry', 'watermelon', 'pizza', 'cake', 'waffle', 'cheese', 'kart_red', 'rocket', 'ufo', 'bike', 'sub', 'car_police', 'car_fire', 'car_taxi', 'star', 'trophy']);
    var cfg = {
      id: 'kidsmemory',
      title: '🧩 MEMORIA SÚPER MUNDO',
      subtitle: 'Encuentra parejas gigantes en 3D · Juega solo o en duelo de 2 niños por turnos',
      bgAccent: '#581C87',
      heroSprite: 'lion',
      charLabel: 'Mascota',
      themeLabel: 'Temática',
      allow2P: true,
      chars: [
        { name: 'Leo Rey', trait: 'Capitán de parejas', sprite: 'lion' },
        { name: 'Pandita', trait: 'Súper memoria', sprite: 'panda' },
        { name: 'Zorrito', trait: 'Rápido y listo', sprite: 'fox' },
        { name: 'Búho Sabio', trait: 'Maestro 100%', sprite: 'owl' }
      ],
      themes: [
        { name: 'Animales 3D', desc: 'León, panda, perro, gato, rana...', iconSprite: 'lion', cardBg: 'linear-gradient(135deg,#15803D,#CA8A04)', pool: ['lion', 'dog', 'cat', 'panda', 'owl', 'tiger', 'fox', 'frog', 'rabbit', 'cow', 'pig', 'monkey'] },
        { name: 'Comida Rica', desc: 'Pizza, tarta, gofre, frutas...', iconSprite: 'pizza', cardBg: 'linear-gradient(135deg,#DB2777,#EA580C)', pool: ['apple', 'banana', 'strawberry', 'watermelon', 'pizza', 'cake', 'waffle', 'cheese', 'bread', 'mushroom', 'ball', 'guitar'] },
        { name: 'Vehículos Pro', desc: 'Cohetes, karts, ovnis, bicis...', iconSprite: 'rocket', cardBg: 'linear-gradient(135deg,#1D4ED8,#7C3AED)', pool: ['kart_red', 'rocket', 'ufo', 'bike', 'sub', 'car_police', 'car_fire', 'car_taxi', 'car_sport', 'dino', 'dragon', 'robot'] }
      ]
    };

    function runMemory(sel) {
      stopKids5Active();
      startMusic(0.20);
      var th = cfg.themes[sel.themeIdx];
      var lvl = sel.level;
      var pairCounts = [4, 6, 8, 10, 12];
      var pairs = pairCounts[Math.min(4, lvl - 1)];
      var cols = pairs <= 4 ? 4 : (pairs <= 6 ? 4 : (pairs <= 8 ? 4 : (pairs <= 10 ? 5 : 6)));
      var rows = Math.ceil((pairs * 2) / cols);

      var deck = [];
      for (var i = 0; i < pairs; i++) {
        var spr = th.pool[i % th.pool.length];
        deck.push({ sprite: spr, open: false, done: false });
        deck.push({ sprite: spr, open: false, done: false });
      }
      for (var s = deck.length - 1; s > 0; s--) {
        var j = Math.floor(Math.random() * (s + 1));
        var tmp = deck[s]; deck[s] = deck[j]; deck[j] = tmp;
      }

      var focus = 0, firstIdx = -1, lock = false, matched = 0, moves = 0;
      var scores = [0, 0], turn = 0;

      function renderBoard() {
        var cardW = Math.floor(96 / cols) - 1;
        var cardH = Math.floor(94 / rows) - 2;
        var cardsHtml = '';
        for (var c = 0; c < deck.length; c++) {
          var card = deck[c];
          var isFoc = (c === focus);
          var show = card.open || card.done;
          var bg = card.done ? '#15803D' : (show ? '#2563EB' : '#1E293B');
          cardsHtml +=
            '<div data-card="' + c + '" style="width:' + cardW + '%;height:' + cardH + '%;margin:0.75%;background:' + bg + ';border:5px solid ' + (isFoc ? '#FACC15' : (card.done ? '#86EFAC' : 'rgba(255,255,255,0.22)')) + ';border-radius:22px;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;cursor:pointer;box-sizing:border-box;">' +
              (show
                ? '<img src="/tv/assets/sprites/' + card.sprite + '.png" style="width:74%;height:74%;max-width:148px;max-height:148px;object-fit:contain;" />'
                : '<img src="/tv/assets/sprites/star.png" style="width:44%;height:44%;max-width:82px;max-height:82px;opacity:0.45;object-fit:contain;" />') +
            '</div>';
        }

        var hudCenter = sel.players === 2
          ? '<div style="display:-webkit-flex;display:flex;font-size:26px;font-weight:900;"><span style="padding:8px 20px;margin-right:14px;border-radius:14px;background:' + (turn === 0 ? '#2563EB' : '#1E293B') + ';border:3px solid ' + (turn === 0 ? '#FACC15' : 'transparent') + ';">🧑 J1: ' + scores[0] + '</span><span style="padding:8px 20px;border-radius:14px;background:' + (turn === 1 ? '#DB2777' : '#1E293B') + ';border:3px solid ' + (turn === 1 ? '#FACC15' : 'transparent') + ';">👧 J2: ' + scores[1] + '</span></div>'
          : '<div style="font-size:28px;font-weight:900;color:#FACC15;">⭐ Puntos: ' + scores[0] + ' · Parejas: ' + matched + '/' + pairs + '</div>';

        scr.innerHTML =
          '<div style="position:absolute;top:0;left:0;right:0;bottom:0;width:100%;height:100%;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;background:#0B1022;color:#fff;font-family:\'Plus Jakarta Sans\',Arial,sans-serif;box-sizing:border-box;padding:20px 36px;overflow:hidden;">' +
            '<div style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:space-between;justify-content:space-between;margin-bottom:14px;">' +
              '<div style="font-size:28px;font-weight:900;color:#fff;">🧩 ' + th.name + ' · Nivel ' + lvl + '</div>' +
              hudCenter +
              '<div style="font-size:20px;font-weight:800;color:#CBD5E1;">◀▶▲▼ Elegir · OK Girar · BACK Salir</div>' +
            '</div>' +
            '<div style="-webkit-flex:1;flex:1;display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;-webkit-align-content:center;align-content:center;-webkit-justify-content:center;justify-content:center;width:100%;height:84%;">' +
              cardsHtml +
            '</div>' +
            '<div id="k5-overlay" style="display:none;position:absolute;top:0;left:0;right:0;bottom:0;width:100%;height:100%;background:rgba(4,7,18,0.88);z-index:20;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;"></div>' +
          '</div>';

        var els = scr.querySelectorAll('[data-card]');
        for (var k = 0; k < els.length; k++) {
          (function (el, idx) { el.onclick = function () { focus = idx; pickCard(idx); }; })(els[k], k);
        }
      }

      function pickCard(idx) {
        if (lock || deck[idx].open || deck[idx].done) return;
        deck[idx].open = true;
        sfx('flip', 0.9);
        renderBoard();
        if (firstIdx < 0) {
          firstIdx = idx;
          return;
        }
        moves++;
        var a = deck[firstIdx], b = deck[idx];
        var prevIdx = firstIdx;
        firstIdx = -1;
        if (a.sprite === b.sprite) {
          a.done = true; b.done = true;
          matched++; scores[turn] += 200;
          sfx('correct', 0.95);
          renderBoard();
          if (matched >= pairs) {
            var ov = scr.querySelector('#k5-overlay');
            var winTitle = sel.players === 2
              ? (scores[0] > scores[1] ? '🏆 ¡GANA JUGADOR 1!' : (scores[1] > scores[0] ? '🏆 ¡GANA JUGADOR 2!' : '🏆 ¡EMPATE GENIAL!'))
              : '🏆 ¡MEMORIA PERFECTA!';
            showResultOverlay({ overlay: ov }, {
              won: true, gameId: cfg.id, level: lvl, stars: moves <= pairs * 2 ? 3 : 2,
              title: winTitle,
              summary: sel.players === 2 ? ('J1: ' + scores[0] + ' pts · J2: ' + scores[1] + ' pts') : ('Completado en ' + moves + ' intentos · ⭐ ' + scores[0] + ' pts'),
              onNext: function () { runMemory({ charIdx: sel.charIdx, themeIdx: sel.themeIdx, level: Math.min(5, lvl + 1), players: sel.players }); },
              onRetry: function () { runMemory(sel); },
              onMenu: function () { renderSelectorScreen(scr, cfg, runMemory); }
            });
          }
        } else {
          lock = true;
          sfx('wrong', 0.7);
          setTimeout(function () {
            deck[prevIdx].open = false;
            deck[idx].open = false;
            if (sel.players === 2) turn = turn === 0 ? 1 : 0;
            lock = false;
            renderBoard();
          }, 820);
        }
      }

      renderBoard();
      tvGameKeyHandler = function (e, code) {
        if (code === 37 || code === 21) { if (e.preventDefault) e.preventDefault(); focus = (focus + deck.length - 1) % deck.length; sfx('click', 0.65); renderBoard(); return true; }
        if (code === 39 || code === 22) { if (e.preventDefault) e.preventDefault(); focus = (focus + 1) % deck.length; sfx('click', 0.65); renderBoard(); return true; }
        if (code === 38 || code === 19) { if (e.preventDefault) e.preventDefault(); focus = (focus - cols + deck.length) % deck.length; sfx('click', 0.65); renderBoard(); return true; }
        if (code === 40 || code === 20) { if (e.preventDefault) e.preventDefault(); focus = (focus + cols) % deck.length; sfx('click', 0.65); renderBoard(); return true; }
        if (code === 13 || code === 23 || code === 66 || code === 32) { if (e.preventDefault) e.preventDefault(); pickCard(focus); return true; }
        return true;
      };
    }
    renderSelectorScreen(scr, cfg, runMemory);
  }

  window.startSuperKartGame = startKidsKartGame;
  window.startDinoJumpGame = startKidsDinoGame;
  window.startOceanQuestGame = startKidsOceanGame;
  window.startSpaceHeroGame = startKidsSpaceGame;
  window.startFarmMatchGame = startKidsMemoryGame;
  window.startKidsKartGame = startKidsKartGame;
  window.startKidsDinoGame = startKidsDinoGame;
  window.startKidsOceanGame = startKidsOceanGame;
  window.startKidsSpaceGame = startKidsSpaceGame;
  window.startKidsMemoryGame = startKidsMemoryGame;
})();
