/* Pure ES5 CouchPlay TV (Itch.io) Full-Screen Smart TV Arcade Player */
(function () {
  var activeEmbedUrl = '';
  var activeGameObj = null;
  var activeFetchToken = 0;
  var activeExitListener = null;

  function getApiOrigin() {
    if (window.__RIFFAN_API_ORIGIN__) return window.__RIFFAN_API_ORIGIN__;
    if (window.location && /^https?:/i.test(window.location.protocol)) {
      return window.location.origin;
    }
    return '';
  }

  function resolveEmbedSrc(rawEmbedUrl) {
    if (!rawEmbedUrl) return '';
    if (rawEmbedUrl.charAt(0) === '/') {
      return getApiOrigin() + rawEmbedUrl;
    }
    return rawEmbedUrl;
  }

  function esc(str) {
    if (typeof escapeHtml === 'function') return escapeHtml(str);
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function closeCouchPlayGame() {
    activeFetchToken += 1;
    activeEmbedUrl = '';
    activeGameObj = null;
    if (activeExitListener) {
      try { window.removeEventListener('message', activeExitListener); } catch (e) {}
      activeExitListener = null;
    }
    var scr = document.getElementById('tv-games-screen');
    if (scr) {
      var fr = scr.querySelector('#cp-game-iframe');
      if (fr) {
        try { fr.src = 'about:blank'; } catch (e) {}
      }
    }
  }
  window.closeCouchPlayGame = closeCouchPlayGame;

  function startCouchPlayGame(scr, gameObj) {
    if (!scr || !gameObj || !gameObj.url) return;
    closeCouchPlayGame();
    activeGameObj = gameObj;
    var myToken = ++activeFetchToken;
    var titleText = gameObj.title || 'CouchPlay TV';
    var authorText = gameObj.author ? (' · ' + gameObj.author) : '';
    var genreText = gameObj.genre || 'Arcade';

    activeExitListener = function (ev) {
      if (myToken !== activeFetchToken) return;
      if (ev && ev.data && ev.data.type === 'riffan-couchplay-exit') {
        if (typeof window.closeTvGame === 'function') {
          window.closeTvGame();
        }
      }
    };
    window.addEventListener('message', activeExitListener);

    scr.innerHTML =
      '<div id="cp-player-wrap" style="position:absolute;top:0;left:0;right:0;bottom:0;background:#05070E;color:#FFF;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;">' +
        '<div id="cp-topbar" class="tv-game-topbar" style="height:52px;min-height:52px;padding:0 18px;background:#0B1020;border-bottom:1px solid rgba(255,255,255,0.12);display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:space-between;justify-content:space-between;z-index:20;">' +
          '<div style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;overflow:hidden;">' +
            '<button type="button" id="cp-btn-back" class="tv-btn" tabindex="0" style="padding:8px 16px;font-size:15px;font-weight:900;margin-right:12px;background:#DC2626;border-color:#EF4444;color:#FFF;">✕ Salir</button>' +
            '<span style="font-size:17px;font-weight:800;color:#FFF;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:460px;">' + esc(titleText) + '</span>' +
            '<span style="margin-left:10px;font-size:13px;font-weight:700;color:#A78BFA;white-space:nowrap;">' + esc(genreText + authorText) + '</span>' +
          '</div>' +
          '<div style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;">' +
            '<span style="font-size:13px;color:#CBD5E1;margin-right:12px;">🎮 Flechas / OK / Gamepad</span>' +
            '<button type="button" id="cp-btn-focus" class="tv-btn" tabindex="0" style="padding:8px 14px;font-size:14px;font-weight:800;margin-right:8px;">🎮 Jugar</button>' +
            '<button type="button" id="cp-btn-reload" class="tv-btn" tabindex="0" style="padding:8px 14px;font-size:14px;font-weight:800;">↻ Recargar</button>' +
          '</div>' +
        '</div>' +
        '<div id="cp-stage" style="position:relative;-webkit-flex:1;flex:1;width:100%;height:100%;background:#000;overflow:hidden;">' +
          '<div id="cp-loading" style="position:absolute;top:0;left:0;right:0;bottom:0;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;background:#070B18;text-align:center;padding:30px;">' +
            '<div style="font-size:32px;font-weight:900;color:#FFF;margin-bottom:10px;">Cargando ' + esc(titleText) + '...</div>' +
            '<div style="font-size:16px;color:#A78BFA;font-weight:700;">Conectando con CouchPlay TV · Itch.io HTML5</div>' +
          '</div>' +
          '<iframe id="cp-game-iframe" tabindex="0" title="' + esc(titleText) + '" allowfullscreen="true" webkitallowfullscreen="true" mozallowfullscreen="true" allow="autoplay; fullscreen *; gamepad; accelerometer; gyroscope; microphone" scrolling="no" style="display:none;position:absolute;top:0;left:0;width:100%;height:100%;border:none;background:#000;"></iframe>' +
        '</div>' +
      '</div>';

    var btnBack = document.getElementById('cp-btn-back');
    var btnFocus = document.getElementById('cp-btn-focus');
    var btnReload = document.getElementById('cp-btn-reload');
    var loadingBox = document.getElementById('cp-loading');
    var iframeEl = document.getElementById('cp-game-iframe');

    function focusGameFrame() {
      if (iframeEl && iframeEl.style.display !== 'none') {
        try {
          iframeEl.focus();
          if (iframeEl.contentWindow) {
            if (iframeEl.contentWindow.focus) iframeEl.contentWindow.focus();
            var doc = iframeEl.contentWindow.document;
            if (doc) {
              var cvs = doc.querySelector('canvas,[tabindex]');
              if (cvs && cvs.focus) cvs.focus();
            }
          }
        } catch (e) {}
      }
    }

    if (btnBack) {
      btnBack.onclick = function () {
        if (typeof window.closeTvGame === 'function') window.closeTvGame();
      };
      btnBack.focus();
    }
    if (btnFocus) {
      btnFocus.onclick = focusGameFrame;
    }
    if (btnReload) {
      btnReload.onclick = function () {
        if (iframeEl && activeEmbedUrl) {
          iframeEl.src = activeEmbedUrl;
          setTimeout(focusGameFrame, 450);
        } else {
          startCouchPlayGame(scr, activeGameObj || gameObj);
        }
      };
    }

    tvGameKeyHandler = function (e, code) {
      if (code === 40 || code === 20) {
        if (e && e.preventDefault) e.preventDefault();
        focusGameFrame();
        return true;
      }
      if (code === 38 || code === 19) {
        if (btnBack && btnBack.focus) btnBack.focus();
        return true;
      }
      return false;
    };

    var apiUrl = getApiOrigin() + '/api/games/couchplay/embed?url=' + encodeURIComponent(gameObj.url);
    var xhr = new XMLHttpRequest();
    xhr.open('GET', apiUrl, true);
    xhr.timeout = 11000;
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4 || myToken !== activeFetchToken) return;
      var ok = false;
      var data = null;
      try {
        if (xhr.status >= 200 && xhr.status < 300) {
          data = JSON.parse(xhr.responseText);
          ok = Boolean(data && data.ok && data.embedUrl);
        }
      } catch (err) {}

      if (!ok || !iframeEl) {
        if (loadingBox) {
          loadingBox.innerHTML =
            '<div style="font-size:26px;font-weight:900;color:#FCA5A5;margin-bottom:10px;">No se pudo iniciar este juego en la TV</div>' +
            '<div style="font-size:15px;color:#CBD5E1;margin-bottom:20px;">' + esc((data && data.error) || 'Este juego puede requerir descarga PC o conexión externa bloqueada.') + '</div>' +
            '<button type="button" id="cp-err-exit" class="tv-btn-primary" tabindex="0" style="font-size:18px;padding:12px 26px;">Volver al Catálogo</button>';
          var errExit = document.getElementById('cp-err-exit');
          if (errExit) {
            errExit.onclick = function () { if (typeof window.closeTvGame === 'function') window.closeTvGame(); };
            errExit.focus();
          }
        }
        return;
      }

      activeEmbedUrl = resolveEmbedSrc(data.embedUrl);
      iframeEl.onload = function () {
        if (myToken !== activeFetchToken) return;
        if (loadingBox) loadingBox.style.display = 'none';
        iframeEl.style.display = 'block';
        setTimeout(focusGameFrame, 180);
        setTimeout(focusGameFrame, 750);
      };
      iframeEl.src = activeEmbedUrl;
      setTimeout(function () {
        if (myToken !== activeFetchToken) return;
        if (loadingBox && loadingBox.style.display !== 'none') {
          loadingBox.style.display = 'none';
          iframeEl.style.display = 'block';
          setTimeout(focusGameFrame, 120);
        }
      }, 4500);
    };
    xhr.ontimeout = function () {
      if (myToken !== activeFetchToken || !loadingBox) return;
      loadingBox.innerHTML =
        '<div style="font-size:24px;font-weight:900;color:#FCA5A5;margin-bottom:12px;">Tiempo agotado cargando el juego</div>' +
        '<button type="button" id="cp-err-exit2" class="tv-btn-primary" tabindex="0">Volver</button>';
      var b2 = document.getElementById('cp-err-exit2');
      if (b2) { b2.onclick = function () { if (typeof window.closeTvGame === 'function') window.closeTvGame(); }; b2.focus(); }
    };
    xhr.send(null);
  }
  window.startCouchPlayGame = startCouchPlayGame;
})();
