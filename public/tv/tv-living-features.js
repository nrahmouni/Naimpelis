/* Receiver-only movie details and music, ES5 for embedded TV browsers. */
function tvLivingEl(tag, cls, value) {
  var el = document.createElement(tag);
  if (cls) el.className = cls;
  if (value !== undefined) el.textContent = String(value);
  return el;
}
function tvLivingButton(text, handler, cls) {
  var b = tvLivingEl('button', cls || 'tv-btn', text);
  b.type = 'button'; b.onclick = handler; return b;
}
function tvLivingCopy(es, ca, en) { return tvEpgCopy(es, ca, en); }
function tvLivingImage(src, cls) {
  var img = tvLivingEl('img', cls); img.alt = '';
  img.setAttribute('loading', 'lazy');
  img.onerror = function () { img.style.visibility = 'hidden'; };
  if (src) img.src = src; else img.style.visibility = 'hidden';
  return img;
}
function closeTvMovieDetails(restore) {
  var modal = document.getElementById('tv-movie-details');
  if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
  if (typeof invalidateTvFocusCache === 'function') invalidateTvFocusCache();
  if (restore && lastHubFocusedEl && document.body.contains(lastHubFocusedEl)) lastHubFocusedEl.focus();
}
function openTvMovieDetails(movie) {
  closeTvMovieDetails(false);
  var modal = tvLivingEl('div', 'tv-living-modal'); modal.id = 'tv-movie-details';
  modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'tv-movie-title');
  var panel = tvLivingEl('div', 'tv-living-movie-panel');
  var poster = tvLivingImage(movie.poster || movie.backdrop, 'tv-living-movie-art');
  panel.appendChild(poster);
  var content = tvLivingEl('div', 'tv-living-movie-copy');
  var close = tvLivingButton(tvLivingCopy('Volver', 'Tornar', 'Back'), function () { closeTvMovieDetails(true); });
  content.appendChild(close);
  var heading = tvLivingEl('h1', '', movie.title || tvT('movieLabel')); heading.id = 'tv-movie-title';
  content.appendChild(heading);
  var meta = [movie.year, movie.rating ? '★ ' + movie.rating : ''].filter(function (v) { return !!v; }).join(' · ');
  if (meta) content.appendChild(tvLivingEl('p', 'tv-living-meta', meta));
  var synopsis = tvLivingEl('p', 'tv-living-synopsis', movie.overview || tvLivingCopy('Sin sinopsis disponible.', 'Sense sinopsi disponible.', 'Synopsis unavailable.'));
  content.appendChild(synopsis);
  var lang = 'ES';
  var options = tvLivingEl('div', 'tv-living-actions');
  options.setAttribute('role', 'group'); options.setAttribute('aria-label', tvLivingCopy('Idioma de reproducción', 'Idioma de reproducció', 'Playback language'));
  var langs = movie._forceEs ? [['ES','Castellano']] : [['ES','Castellano'],['LAT','Latino'],['VOSE','VOSE'],['EN','English']];
  for (var i = 0; i < langs.length; i++) {
    (function (pair) {
      var choice = tvLivingButton(pair[1], function () {
        lang = pair[0];
        var buttons = options.querySelectorAll('button');
        for (var j = 0; j < buttons.length; j++) {
          var selected = buttons[j] === choice;
          buttons[j].className = 'tv-filter-pill' + (selected ? ' active' : '');
          buttons[j].setAttribute('aria-pressed', selected ? 'true' : 'false');
        }
      }, 'tv-filter-pill' + (pair[0] === lang ? ' active' : ''));
      choice.setAttribute('aria-pressed', pair[0] === lang ? 'true' : 'false');
      options.appendChild(choice);
    })(langs[i]);
  }
  var play = tvLivingButton(tvLivingCopy('Reproducir', 'Reproduir', 'Play'), function () {
    closeTvMovieDetails(false); unlockAudio(); playMovieOnTv(movie, lang);
  }, 'tv-btn-primary');
  content.appendChild(play);
  if (typeof tvFavoriteButton === 'function') content.appendChild(tvFavoriteButton(movie));
  content.appendChild(options);
  panel.appendChild(content); modal.appendChild(panel); document.body.appendChild(modal);
  if (typeof invalidateTvFocusCache === 'function') invalidateTvFocusCache();
  play.focus();
}

var tvMusic = { home: null, homeAt: 0, loading: false, error: false, query: '', results: null, detail: null,
  section: 'tracks', page: 0, seq: 0, playSeq: 0, audio: null, hls: null, current: null, queue: [], index: -1, status: '', preview: false };
function tvMusicActive() { return activeScreen === 'hub' && activeHubTab === 'music'; }
function tvMusicStatus(value) {
  tvMusic.status = value;
  var el = document.getElementById('tv-music-status');
  if (el) el.textContent = value;
}
function stopTvMusic() {
  tvMusic.playSeq++;
  if (tvMusic.hls) { try { tvMusic.hls.destroy(); } catch (e) {} tvMusic.hls = null; }
  if (tvMusic.audio) {
    var audio = tvMusic.audio; tvMusic.audio = null;
    audio.onended = audio.onerror = audio.onplaying = audio.onpause = audio.ontimeupdate = null;
    try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e2) {}
    if (audio.parentNode) audio.parentNode.removeChild(audio);
  }
  tvMusic.current = null; tvMusic.status = ''; tvMusic.preview = false;
}
function tvMusicRedraw(focusId) {
  if (!tvMusicActive()) return;
  renderHubContent();
  if (focusId) {
    var target = document.getElementById(focusId);
    if (target) target.focus();
  }
}
function tvMusicBack() {
  if (tvMusic.detail || tvMusic.query) {
    tvMusic.seq++; tvMusic.loading = false; tvMusic.error = false;
    if (tvMusic.detail) tvMusic.detail = null;
    else { tvMusic.query = ''; tvMusic.results = null; }
    tvMusic.section = 'tracks'; tvMusic.page = 0;
    tvMusicRedraw('tv-music-search-input'); return true;
  }
  return false;
}
function tvMusicLoadHome() {
  if (tvMusic.loading || (tvMusic.home && Date.now() - tvMusic.homeAt < 180000)) return;
  var seq = ++tvMusic.seq; tvMusic.loading = true; tvMusic.error = false;
  xhrJson('GET', '/api/music/home', null, function (err, data) {
    if (seq !== tvMusic.seq) return;
    tvMusic.loading = false; tvMusic.error = !!err || !data || !data.success;
    if (!tvMusic.error) { tvMusic.home = data; tvMusic.homeAt = Date.now(); }
    tvMusicRedraw();
  });
}
function tvMusicSearch(q) {
  tvMusic.query = String(q || '').replace(/^\s+|\s+$/g, ''); tvMusic.detail = null;
  tvMusic.results = null; tvMusic.page = 0; tvMusic.section = 'tracks'; tvMusic.error = false;
  var seq = ++tvMusic.seq; tvMusic.loading = !!tvMusic.query;
  tvMusicRedraw('tv-music-search-input');
  if (!tvMusic.query) return;
  xhrJson('GET', '/api/music/search?q=' + encodeURIComponent(tvMusic.query), null, function (err, data) {
    if (seq !== tvMusic.seq) return;
    tvMusic.loading = false; tvMusic.error = !!err || !data || !data.success;
    if (!tvMusic.error) {
      tvMusic.results = data;
      if (!(data.tracks || []).length) {
        var tabs = ['albums','artists','playlists','radios'];
        for (var i = 0; i < tabs.length; i++) if ((data[tabs[i]] || []).length) { tvMusic.section = tabs[i]; break; }
      }
    }
    tvMusicRedraw('tv-music-result-0');
  });
}
function tvMusicOpen(kind, item) {
  var seq = ++tvMusic.seq; tvMusic.detail = { title: item.title || item.name, tracks: [] };
  tvMusic.loading = true; tvMusic.error = false; tvMusic.page = 0;
  tvMusicRedraw('tv-music-back');
  xhrJson('GET', '/api/music/' + kind + '/' + encodeURIComponent(item.id), null, function (err, data) {
    if (seq !== tvMusic.seq) return;
    tvMusic.loading = false; tvMusic.error = !!err || !data || !data.success;
    if (!tvMusic.error) tvMusic.detail.tracks = data.tracks || data.topTracks || [];
    tvMusicRedraw('tv-music-result-0');
  });
}
function tvMusicTrackParams(track) {
  var args = { trackId: track.id || '', title: track.title || '', artist: (track.artist || {}).name || '', duration: track.durationSec || 0, preferAudio: '1' };
  var map = { preview: 'previewUrl', scId: 'soundcloudId', audiusId: 'audiusId', ytId: 'youtubeVideoId', isrc: 'isrc' };
  Object.keys(map).forEach(function (key) { if (track[map[key]]) args[key] = track[map[key]]; });
  return Object.keys(args).map(function (key) { return encodeURIComponent(key) + '=' + encodeURIComponent(String(args[key])); }).join('&');
}
function tvMusicProxy(url) {
  if (!url) return '';
  if (url.charAt(0) === '/' && url.charAt(1) !== '/') return url;
  if (/^https?:\/\//i.test(url)) return '/api/music/stream-proxy?url=' + encodeURIComponent(url);
  return '';
}
function tvMusicSource(data, item) {
  data = data || {};
  var candidates = [data].concat(Array.isArray(data.alternatives) ? data.alternatives : []);
  for (var i = 0; i < candidates.length; i++) {
    var c = candidates[i];
    if (c && c.sourceType !== 'youtube' && c.sourceType !== 'preview' && c.fullLength) {
      var url = tvMusicProxy(c.proxiedUrl || c.streamUrl);
      if (url) return { url: url, hls: c.sourceType === 'audio-hls', preview: false };
    }
  }
  var preview = tvMusicProxy(data.previewUrl || item.previewUrl);
  if (!preview && data.sourceType === 'preview') preview = tvMusicProxy(data.proxiedUrl || data.streamUrl);
  return preview ? { url: preview, hls: false, preview: true } : null;
}
function tvMusicAudioStart(seq, source) {
  if (seq !== tvMusic.playSeq || !tvMusicActive()) return;
  var audio = document.createElement('audio'); tvMusic.audio = audio;
  audio.preload = 'auto'; document.body.appendChild(audio);
  tvMusic.preview = source.preview;
  audio.onplaying = function () { if (tvMusic.audio === audio) tvMusicStatus(source.preview ? tvLivingCopy('Vista previa', 'Previsualització', 'Preview') : tvLivingCopy('Reproduciendo', 'Reproduint', 'Playing')); };
  audio.onpause = function () { if (tvMusic.audio === audio && !audio.ended) tvMusicStatus(tvLivingCopy('En pausa', 'En pausa', 'Paused')); };
  audio.onerror = function () { if (tvMusic.audio === audio) tvMusicStatus(tvLivingCopy('No se puede reproducir esta fuente.', 'No es pot reproduir aquesta font.', 'This source cannot be played.')); };
  audio.onended = function () { if (tvMusic.audio !== audio) return; if (tvMusic.index + 1 < tvMusic.queue.length) tvMusicPlay(tvMusic.queue[tvMusic.index+1], tvMusic.queue, tvMusic.index+1, false); else tvMusicStatus(tvLivingCopy('Reproducción finalizada', 'Reproducció finalitzada', 'Playback ended')); };
  function start() {
    try { var p = audio.play(); if (p && p.catch) p.catch(function () { if (tvMusic.audio === audio) tvMusicStatus(tvLivingCopy('Pulsa Reproducir para iniciar el audio.', 'Prem Reproduir per iniciar l’àudio.', 'Press Play to start audio.')); }); }
    catch (e) { tvMusicStatus(tvLivingCopy('Pulsa Reproducir para iniciar el audio.', 'Prem Reproduir per iniciar l’àudio.', 'Press Play to start audio.')); }
  }
  if (source.hls && !audio.canPlayType('application/vnd.apple.mpegurl') && window.Hls && Hls.isSupported()) {
    try {
      var hls = new Hls(); tvMusic.hls = hls;
      hls.on(Hls.Events.MEDIA_ATTACHED, function () { if (seq === tvMusic.playSeq) hls.loadSource(source.url); });
      hls.on(Hls.Events.MANIFEST_PARSED, function () { if (seq === tvMusic.playSeq) start(); });
      hls.on(Hls.Events.ERROR, function (_event, data) { if (seq === tvMusic.playSeq && data && data.fatal) tvMusicStatus(tvLivingCopy('Fuente de audio no disponible.', 'Font d’àudio no disponible.', 'Audio source unavailable.')); });
      hls.attachMedia(audio);
      return;
    } catch (e2) {}
  }
  audio.src = source.url; start();
}
function tvMusicPlay(item, queue, index, radio) {
  stopTvMusic(); var seq = tvMusic.playSeq;
  tvMusic.current = item; tvMusic.queue = radio ? [] : queue; tvMusic.index = index;
  tvMusic.status = tvLivingCopy('Conectando…', 'Connectant…', 'Connecting…');
  tvMusicRedraw('tv-music-play');
  if (radio) {
    var url = tvMusicProxy(item.streamUrl);
    if (url) tvMusicAudioStart(seq, { url: url, hls: /\.m3u8(?:[?#]|$)/i.test(item.streamUrl), preview: false });
    else tvMusicStatus(tvLivingCopy('Emisora no disponible.', 'Emissora no disponible.', 'Station unavailable.'));
    return;
  }
  xhrJson('GET', '/api/music/play?' + tvMusicTrackParams(item), null, function (err, data) {
    if (seq !== tvMusic.playSeq || !tvMusicActive()) return;
    var source = tvMusicSource(err ? null : data, item);
    if (source) tvMusicAudioStart(seq, source);
    else tvMusicStatus(tvLivingCopy('No hay audio compatible con este televisor.', 'No hi ha àudio compatible amb aquest televisor.', 'No compatible audio source for this TV.'));
  });
}
function renderTvMusicInto(parent) {
  var title = tvLivingEl('h1', 'tv-music-title', 'Riffan Music'); parent.appendChild(title);
  var form = tvLivingEl('form', 'tv-music-search');
  var input = tvLivingEl('input', 'tv-search-input'); input.id = 'tv-music-search-input'; input.type = 'text'; input.value = tvMusic.query;
  input.placeholder = tvLivingCopy('Canción, artista o álbum', 'Cançó, artista o àlbum', 'Song, artist or album');
  input.setAttribute('aria-label', input.placeholder);
  var search = tvLivingButton(tvT('searchSubmit'), null, 'tv-btn-primary'); search.type = 'submit';
  form.onsubmit = function (e) { e.preventDefault(); tvMusicSearch(input.value); return false; };
  form.appendChild(input); form.appendChild(search); parent.appendChild(form);
  if (tvMusic.current) {
    var now = tvLivingEl('section', 'tv-music-now');
    now.appendChild(tvLivingEl('strong', '', tvMusic.current.title || tvMusic.current.name));
    var status = tvLivingEl('p', 'tv-living-meta', tvMusic.status); status.id = 'tv-music-status'; status.setAttribute('role', 'status'); now.appendChild(status);
    var controls = tvLivingEl('div', 'tv-living-actions');
    var play = tvLivingButton(tvLivingCopy('Reproducir', 'Reproduir', 'Play'), function () {
      if (!tvMusic.audio) return;
      var p = tvMusic.audio.play(); if (p && p.catch) p.catch(function () {});
    }); play.id = 'tv-music-play'; controls.appendChild(play);
    controls.appendChild(tvLivingButton(tvLivingCopy('Pausa', 'Pausa', 'Pause'), function () { if (tvMusic.audio) tvMusic.audio.pause(); }));
    if (tvMusic.index + 1 < tvMusic.queue.length) controls.appendChild(tvLivingButton(tvLivingCopy('Siguiente', 'Següent', 'Next'), function () { tvMusicPlay(tvMusic.queue[tvMusic.index+1], tvMusic.queue, tvMusic.index+1, false); }));
    controls.appendChild(tvLivingButton(tvLivingCopy('Detener', 'Aturar', 'Stop'), function () { stopTvMusic(); tvMusicRedraw('tv-music-search-input'); }));
    now.appendChild(controls); parent.appendChild(now);
  }
  if (tvMusic.detail || tvMusic.query) {
    var back = tvLivingButton(tvLivingCopy('Volver al catálogo', 'Tornar al catàleg', 'Back to catalogue'), tvMusicBack); back.id = 'tv-music-back'; parent.appendChild(back);
  }
  if (!tvMusic.home && !tvMusic.query && !tvMusic.detail && !tvMusic.loading && !tvMusic.error) {
    tvMusicLoadHome();
  }
  if (tvMusic.loading) { parent.appendChild(tvLivingEl('p','tv-empty-state',tvLivingCopy('Cargando música…','Carregant música…','Loading music…'))); return; }
  if (tvMusic.error) {
    var error = tvLivingEl('div','tv-empty-state',tvLivingCopy('No se ha podido cargar el catálogo.','No s’ha pogut carregar el catàleg.','Could not load catalogue.'));
    error.appendChild(tvLivingButton(tvLivingCopy('Reintentar','Tornar-ho a provar','Retry'),function () { if (tvMusic.detail) tvMusicBack(); else if (tvMusic.query) tvMusicSearch(tvMusic.query); else { tvMusic.error = false; tvMusic.homeAt = 0; tvMusicLoadHome(); tvMusicRedraw(); } }));
    parent.appendChild(error); return;
  }
  var source = tvMusic.results || tvMusic.home || {};
  var groups = tvMusic.results ? [
    ['tracks',tvLivingCopy('Canciones','Cançons','Songs'),'track'],
    ['albums',tvLivingCopy('Álbumes','Àlbums','Albums'),'album'],
    ['artists',tvLivingCopy('Artistas','Artistes','Artists'),'artist'],
    ['playlists',tvLivingCopy('Listas','Llistes','Playlists'),'playlist'],
    ['radios','Radio','radio']
  ] : [
    ['topTracks',tvLivingCopy('Éxitos','Èxits','Hits'),'track'],
    ['spainHits',tvLivingCopy('España','Espanya','Spain'),'track'],
    ['topAlbums',tvLivingCopy('Álbumes','Àlbums','Albums'),'album'],
    ['topArtists',tvLivingCopy('Artistas','Artistes','Artists'),'artist'],
    ['editorialPlaylists',tvLivingCopy('Listas','Llistes','Playlists'),'playlist'],
    ['radios','Radio','radio']
  ];
  var items = [], kind = 'track', label = '';
  if (tvMusic.detail) { items = tvMusic.detail.tracks; label = tvMusic.detail.title; }
  else {
    var selector = tvLivingEl('div','tv-living-actions');
    var available = groups.filter(function (g) { return Array.isArray(source[g[0]]) && source[g[0]].length; });
    var current = available[0];
    for (var j = 0; j < available.length; j++) if (available[j][0] === tvMusic.section) current = available[j];
    if (current) {
      tvMusic.section = current[0]; items = source[current[0]]; label = current[1]; kind = current[2];
      available.forEach(function (g) {
        var button = tvLivingButton(g[1],function () { tvMusic.section = g[0]; tvMusic.page = 0; tvMusicRedraw('tv-music-category-' + g[0]); },'tv-filter-pill' + (g[0] === current[0] ? ' active' : ''));
        button.id = 'tv-music-category-' + g[0]; button.setAttribute('aria-pressed',g[0] === current[0] ? 'true' : 'false'); selector.appendChild(button);
      });
      parent.appendChild(selector);
    }
  }
  if (!items.length) { parent.appendChild(tvLivingEl('p','tv-empty-state',tvLivingCopy('No hay resultados.','No hi ha resultats.','No results.'))); return; }
  var pageSize = 8, pages = Math.ceil(items.length/pageSize);
  tvMusic.page = Math.min(tvMusic.page,pages-1);
  var header = tvLivingEl('h2','tv-section-title',label); parent.appendChild(header);
  var grid = tvLivingEl('div','tv-music-grid');
  items.slice(tvMusic.page*pageSize,(tvMusic.page+1)*pageSize).forEach(function (item, index) {
    var button = tvLivingButton('',function () {
      if (kind === 'track' || kind === 'radio') tvMusicPlay(item,items,tvMusic.page*pageSize+index,kind === 'radio');
      else tvMusicOpen(kind,item);
    },'tv-music-card');
    button.id = 'tv-music-result-' + index;
    button.appendChild(tvLivingImage(item.coverXl || item.cover || (item.album || {}).cover || item.picture || item.favicon,'tv-music-cover'));
    button.appendChild(tvLivingEl('strong','tv-music-card-title',item.title || item.name));
    var sub = (item.artist || {}).name || item.country || '';
    if (sub) button.appendChild(tvLivingEl('span','tv-living-meta',sub));
    grid.appendChild(button);
  });
  parent.appendChild(grid);
  if (pages > 1) {
    var pager = tvLivingEl('div','tv-living-actions');
    var prev = tvLivingButton(tvLivingCopy('Anterior','Anterior','Previous'),function () { tvMusic.page--; tvMusicRedraw('tv-music-result-0'); }); prev.disabled = tvMusic.page === 0;
    var next = tvLivingButton(tvLivingCopy('Siguiente','Següent','Next'),function () { tvMusic.page++; tvMusicRedraw('tv-music-result-0'); }); next.disabled = tvMusic.page >= pages-1;
    pager.appendChild(prev); pager.appendChild(tvLivingEl('span','tv-living-meta',String(tvMusic.page+1)+' / '+String(pages))); pager.appendChild(next); parent.appendChild(pager);
  }
}
