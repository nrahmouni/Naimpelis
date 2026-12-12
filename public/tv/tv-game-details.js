/* Game details and device-local favorites. ES5, no external dependencies. */
(function () {
  var key = 'riffan_tv_favorites_v1';
  var previousFocus = null;
  var changeCallback = null;
  var favorites = [];
  try {
    var saved = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(saved)) favorites = saved.filter(function (id, index) {
      return typeof id === 'string' && /^[a-z0-9_-]{1,48}$/.test(id) && saved.indexOf(id) === index;
    }).slice(0,100);
  } catch (e) {}
  window.getTvGameFavorites = function () { return favorites.slice(); };
  function button(label, cls) {
    var b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; return b;
  }
  function el(tag, cls, value) {
    var node = document.createElement(tag); node.className = cls;
    if (value) node.textContent = value; return node;
  }
  function invalidate() { if (window.invalidateTvFocusCache) window.invalidateTvFocusCache(); }
  function close(restore) {
    var root = document.getElementById('tv-game-details');
    if (!root) return;
    if (root.parentNode) root.parentNode.removeChild(root);
    var origin = previousFocus; previousFocus = null; changeCallback = null;
    invalidate();
    if (restore !== false) {
      if (origin && document.documentElement.contains(origin) && origin.offsetWidth > 0) origin.focus();
      else {
        var next = document.querySelector('.tv-console-filter.active, .tv-game-card');
        if (next) next.focus();
      }
    }
  }
  window.closeTvGameDetails = function () { close(true); };
  window.openTvGameDetails = function (game, origin, onChange) {
    if (!game || !game.id || !Object.prototype.hasOwnProperty.call(TV_GAME_SCRIPT_DEPS,game.id)) return;
    close(false);
    previousFocus = origin; changeCallback = onChange;
    var root = el('div','tv-game-detail-screen');
    root.id = 'tv-game-details'; root.setAttribute('role','dialog'); root.setAttribute('aria-modal','true');
    root.setAttribute('aria-labelledby','tv-game-detail-title');
    var inner = el('div','tv-game-detail-inner');
    var back = button('← Biblioteca','tv-btn tv-game-detail-back'); back.onclick = function () { close(true); };
    inner.appendChild(back);
    var hero = el('div','tv-game-detail-hero'), copy = el('div','tv-game-detail-copy');
    copy.appendChild(el('div','tv-console-kicker','RIFFAN GAMES'));
    var title = el('h1','tv-game-detail-title',game.title); title.id='tv-game-detail-title'; copy.appendChild(title);
    copy.appendChild(el('span','tv-game-detail-tag',game.badge));
    copy.appendChild(el('p','tv-game-detail-desc',game.desc));
    var actions = el('div','tv-game-detail-actions');
    var launch = button('Jugar ahora','tv-btn-primary');
    launch.onclick = function () {
      var target = previousFocus;
      close(false);
      lastHubFocusedEl = target;
      window.openTvGame(game.id);
    };
    var fav = button('','tv-btn tv-game-detail-favorite');
    function refresh() {
      var saved = favorites.indexOf(game.id) !== -1;
      fav.textContent = saved ? '★ Guardado' : '☆ Favorito';
      fav.setAttribute('aria-pressed',saved?'true':'false');
    }
    fav.onclick = function () {
      var i = favorites.indexOf(game.id);
      if (i !== -1) favorites.splice(i,1); else if (favorites.length < 100) favorites.push(game.id);
      try { localStorage.setItem(key,JSON.stringify(favorites)); } catch (e) {}
      refresh();
      if (changeCallback) changeCallback();
      invalidate();
    };
    refresh();
    actions.appendChild(launch); actions.appendChild(fav); copy.appendChild(actions);
    copy.appendChild(el('p','tv-game-detail-note','Al iniciar el juego verás los controles y las opciones de conexión disponibles para tu dispositivo.'));
    hero.appendChild(copy);
    var art = el('div','tv-game-detail-art');
    var img = document.createElement('img'); img.alt = '';
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(getTvCardSvg(game.id));
    art.appendChild(img); hero.appendChild(art);
    inner.appendChild(hero); root.appendChild(inner); document.body.appendChild(root);
    root.addEventListener('keydown',function(e) {
      if ((e.keyCode || e.which) !== 9) return;
      var controls = [back, launch, fav], i = controls.indexOf(document.activeElement);
      if (e.preventDefault) e.preventDefault();
      controls[(i + (e.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
    });
    invalidate(); launch.focus();
  };
})();
