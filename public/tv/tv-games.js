// ===================================================================
// SMART TV OPEN-SOURCE REPO GAMES HUB + SAMSUNG TIZEN REMOTE (ES5)
// ===================================================================
(function () {
  var tvRepoCatalog = null;
  var tvRepoCatalogLoading = false;
  var activeGameCategory = 'all';
  var activeGameObj = null;
  var activeGameIframe = null;

  function safeArray(v) {
    return Array.isArray(v) ? v : [];
  }

  function escapeGameHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fetchRepoGamesCatalog(cb) {
    if (tvRepoCatalog) {
      cb(tvRepoCatalog);
      return;
    }
    if (tvRepoCatalogLoading) {
      setTimeout(function () { fetchRepoGamesCatalog(cb); }, 120);
      return;
    }
    tvRepoCatalogLoading = true;
    var xhr = new XMLHttpRequest();
    xhr.open('GET', '/api/games/repos-catalog', true);
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) return;
      tvRepoCatalogLoading = false;
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          tvRepoCatalog = JSON.parse(xhr.responseText);
        } catch (e) {
          tvRepoCatalog = { categories: [], games: [], directory: [] };
        }
      } else {
        tvRepoCatalog = { categories: [], games: [], directory: [] };
      }
      cb(tvRepoCatalog);
    };
    xhr.send();
  }

  function forwardRemoteKeyToGame(code, eventType) {
    if (!activeGameIframe || !activeGameIframe.contentWindow) return;
    try {
      activeGameIframe.contentWindow.postMessage({
        type: 'RIFFAN_TV_KEY',
        keyCode: code,
        eventType: eventType || 'keydown'
      }, '*');
    } catch (e) {}
  }

  window.isTvGameActive = function () {
    var gs = document.getElementById('tv-games-screen');
    return Boolean(gs && gs.style.display !== 'none' && activeGameObj);
  };

  window.closeTvGameScreen = function () {
    var gs = document.getElementById('tv-games-screen');
    activeGameObj = null;
    activeGameIframe = null;
    if (gs) {
      gs.style.display = 'none';
      gs.innerHTML = '';
    }
    var content = document.getElementById('hub-dynamic-content');
    if (content && typeof window.renderTvGamesCatalogInto === 'function') {
      var activeBtn = content.querySelector('.tv-game-card, .tv-games-cat-btn');
      if (activeBtn && typeof activeBtn.focus === 'function') {
        setTimeout(function () { activeBtn.focus(); }, 60);
      }
    }
  };

  window.launchTvRepoGame = function (game) {
    var gs = document.getElementById('tv-games-screen');
    if (!gs || !game || !game.playUrl) return;
    activeGameObj = game;

    gs.innerHTML =
      '<div class="tv-game-stage-bar">' +
        '<div class="tv-game-stage-meta">' +
          '<div class="tv-game-stage-title">' + escapeGameHtml(game.name) + '</div>' +
          '<div class="tv-game-stage-hint">Mando TV: ' + escapeGameHtml(game.controlsHint || 'Flechas = Mover · OK = Acción · Volver = Salir') + '</div>' +
        '</div>' +
        '<div class="tv-game-stage-actions">' +
          '<button type="button" id="tv-game-reload-btn" class="tv-btn" tabindex="0">Reiniciar</button>' +
          '<button type="button" id="tv-game-exit-btn" class="tv-btn-primary" tabindex="0">Volver (Return)</button>' +
        '</div>' +
      '</div>' +
      '<div class="tv-game-stage-frame-wrap">' +
        '<iframe id="tv-game-iframe" class="tv-game-stage-iframe" src="' + escapeGameHtml(game.playUrl) + '" allow="autoplay; fullscreen"></iframe>' +
      '</div>';

    gs.style.display = 'flex';
    activeGameIframe = document.getElementById('tv-game-iframe');

    var exitBtn = document.getElementById('tv-game-exit-btn');
    var reloadBtn = document.getElementById('tv-game-reload-btn');
    if (exitBtn) {
      exitBtn.onclick = function () { window.closeTvGameScreen(); };
    }
    if (reloadBtn) {
      reloadBtn.onclick = function () {
        if (activeGameIframe) {
          activeGameIframe.src = game.playUrl;
          setTimeout(function () {
            try { activeGameIframe.focus(); } catch (e) {}
          }, 150);
        }
      };
    }

    if (activeGameIframe) {
      activeGameIframe.onload = function () {
        try { activeGameIframe.focus(); } catch (e) {}
      };
    }
  };

  window.handleTvGameKeyDown = function (e) {
    if (!window.isTvGameActive()) return false;
    var code = e.keyCode || e.which || 0;
    var keyName = e.key || '';

    // Return / Back / Exit on Samsung Tizen or Google TV
    if (code === 10009 || code === 461 || code === 27 || keyName === 'Escape' || keyName === 'GoBack') {
      if (e.preventDefault) e.preventDefault();
      window.closeTvGameScreen();
      return true;
    }

    // Ignore D-pad/OK hijack only when user explicitly focused the bar exit/reload button
    var activeEl = document.activeElement;
    if (activeEl && (activeEl.id === 'tv-game-exit-btn' || activeEl.id === 'tv-game-reload-btn')) {
      if (code === 13) return false;
      if (code === 40) {
        if (e.preventDefault) e.preventDefault();
        if (activeGameIframe) try { activeGameIframe.focus(); } catch (err) {}
        return true;
      }
      return false;
    }

    if (code === 37 || code === 38 || code === 39 || code === 40 || code === 13 || code === 32 || code === 10252 || code === 415) {
      if (e.preventDefault) e.preventDefault();
      forwardRemoteKeyToGame(code, 'keydown');
      return true;
    }
    return false;
  };

  window.handleTvGameKeyUp = function (e) {
    if (!window.isTvGameActive()) return false;
    var code = e.keyCode || e.which || 0;
    if (code === 37 || code === 38 || code === 39 || code === 40 || code === 13 || code === 32) {
      forwardRemoteKeyToGame(code, 'keyup');
      return true;
    }
    return false;
  };

  window.addEventListener('message', function (ev) {
    if (ev && ev.data && ev.data.type === 'RIFFAN_TV_EXIT_GAME') {
      window.closeTvGameScreen();
    }
  });

  window.renderTvGamesCatalogInto = function (container) {
    if (!container) return;
    container.innerHTML = '<div style="padding:32px;color:#a1a1aa;font-size:15px;">Cargando juegos Open-Source para Smart TV...</div>';

    fetchRepoGamesCatalog(function (data) {
      var cats = safeArray(data.categories);
      var allGames = safeArray(data.games);
      var filtered = [];
      var i;
      for (i = 0; i < allGames.length; i++) {
        if (activeGameCategory === 'all' || allGames[i].category === activeGameCategory) {
          filtered.push(allGames[i]);
        }
      }

      container.innerHTML = '';
      var wrap = document.createElement('div');
      wrap.className = 'tv-games-hub-wrap';

      var banner = document.createElement('div');
      banner.className = 'tv-games-banner';
      banner.innerHTML =
        '<div>' +
          '<div class="tv-games-banner-title">Arcade TV Open-Source (' + allGames.length + ' juegos listos)</div>' +
          '<div class="tv-games-banner-sub">Repositorios GitHub integrados: 2048, Pac-Man, Clumsy Bird y sausi-7/games. Usa Flechas + OK del mando Samsung TV y Return para salir.</div>' +
        '</div>';
      wrap.appendChild(banner);

      var catsRow = document.createElement('div');
      catsRow.className = 'tv-games-cats-row';

      function addCatPill(id, label) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tv-games-cat-btn' + (activeGameCategory === id ? ' active' : '');
        btn.textContent = label;
        btn.setAttribute('tabindex', '0');
        btn.onclick = function () {
          activeGameCategory = id;
          window.renderTvGamesCatalogInto(container);
        };
        catsRow.appendChild(btn);
      }

      addCatPill('all', 'Todos (' + allGames.length + ')');
      for (i = 0; i < cats.length; i++) {
        addCatPill(cats[i].id, (cats[i].emoji ? cats[i].emoji + ' ' : '') + cats[i].label);
      }
      wrap.appendChild(catsRow);

      var grid = document.createElement('div');
      grid.className = 'tv-games-grid';

      for (i = 0; i < filtered.length; i++) {
        (function (game) {
          var card = document.createElement('button');
          card.type = 'button';
          card.className = 'tv-game-card';
          card.setAttribute('tabindex', '0');
          card.innerHTML =
            '<div>' +
              '<div class="tv-game-card-repo">' + escapeGameHtml(game.repo + ' · ' + game.tech) + '</div>' +
              '<div class="tv-game-card-title">' + escapeGameHtml(game.name) + '</div>' +
              '<div class="tv-game-card-desc">' + escapeGameHtml(game.description || '') + '</div>' +
            '</div>' +
            '<div class="tv-game-card-foot">OK para jugar · Mando TV compatible</div>';
          card.onclick = function () {
            window.launchTvRepoGame(game);
          };
          grid.appendChild(card);
        })(filtered[i]);
      }

      wrap.appendChild(grid);
      container.appendChild(wrap);

      setTimeout(function () {
        var firstFocusable = wrap.querySelector('.tv-games-cat-btn.active, .tv-game-card');
        if (firstFocusable && typeof firstFocusable.focus === 'function') {
          if (!document.activeElement || document.activeElement === document.body) {
            firstFocusable.focus();
          }
        }
      }, 80);
    });
  };
})();
