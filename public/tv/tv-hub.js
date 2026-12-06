// ===================================================================
// TV v2 10-FOOT BROADCAST HUB, RESUME CHANNEL, LIVE TDT/DAZN & SEARCH (ES5)
// ===================================================================
var TV_TDT_SNAP_KEY = 'naim_tv_tdt_snap_v2';
var tvLiveFilterDebounce = null;
var tvSearchDebounce = null;
var tvProgressiveRenderTimer = null;

var SVG_ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
var SVG_ICON_TV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="14" rx="2"/><polyline points="8 2 12 6 16 2"/></svg>';
var SVG_ICON_SPORTS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="12 7 16 10 14.5 15 9.5 15 8 10 12 7"/></svg>';
var SVG_ICON_SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>';
var SVG_ICON_PHONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="2"/><line x1="11" y1="18" x2="13" y2="18"/></svg>';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getChannelBrandGradient(ch) {
  var id = String(ch.id || '').toLowerCase();
  var cat = String(ch.category || '').toLowerCase();
  if (id === 'tdt-la1' || id === 'tdt-24h') return 'linear-gradient(135deg, #0055b8 0%, #091834 100%)';
  if (id === 'tdt-la2') return 'linear-gradient(135deg, #027c8c 0%, #091f28 100%)';
  if (id === 'tdt-antena3' || id === 'tdt-neox' || id === 'tdt-mega') return 'linear-gradient(135deg, #d94e0f 0%, #2a120a 100%)';
  if (id === 'tdt-cuatro') return 'linear-gradient(135deg, #c81938 0%, #240912 100%)';
  if (id === 'tdt-telecinco' || id === 'tdt-fdf') return 'linear-gradient(135deg, #0284c7 0%, #0a192e 100%)';
  if (id === 'tdt-lasexta') return 'linear-gradient(135deg, #059669 0%, #092119 100%)';
  if (cat === 'movistar') return 'linear-gradient(135deg, #0077b6 0%, #091324 100%)';
  if (cat === 'dazn') return 'linear-gradient(135deg, #27272f 0%, #09090d 100%)';
  if (cat === 'bein_arabic') return 'linear-gradient(135deg, #5b21b6 0%, #140b24 100%)';
  if (cat === 'marruecos') return 'linear-gradient(135deg, #b91c1c 0%, #142b1d 100%)';
  if (cat === 'documentales') return 'linear-gradient(135deg, #b45309 0%, #1c1406 100%)';
  if (cat === 'usa_tv') return 'linear-gradient(135deg, #1d4ed8 0%, #180d22 100%)';
  if (cat === 'europa_tv') return 'linear-gradient(135deg, #0f766e 0%, #0c1726 100%)';
  if (cat === 'noticias_intl') return 'linear-gradient(135deg, #d97706 0%, #1c130a 100%)';
  if (cat === 'uk_sports') return 'linear-gradient(135deg, #1d4ed8 0%, #3b0a24 100%)';
  if (cat === 'china_football') return 'linear-gradient(135deg, #be123c 0%, #1f0a12 100%)';
  if (cat === 'espn' || cat === 'dsports' || cat === 'beinsports') return 'linear-gradient(135deg, #991b1b 0%, #160a0d 100%)';
  if (cat === 'cine_series' || cat === 'tnt_space') return 'linear-gradient(135deg, #6d28d9 0%, #160e26 100%)';
  if (cat === 'infantil_autonomicas') return 'linear-gradient(135deg, #0f766e 0%, #0e1d20 100%)';
  return 'linear-gradient(135deg, #3b2472 0%, #121218 100%)';
}

var SVG_ICON_KIDS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4 4 0 0 0 7 0"/><line x1="9" y1="9.5" x2="9.01" y2="9.5"/><line x1="15" y1="9.5" x2="15.01" y2="9.5"/></svg>';
var SVG_ICON_GAMES = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="4"/><line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><circle cx="15.5" cy="10.5" r="1"/><circle cx="17.5" cy="13" r="1"/></svg>';
var SVG_ICON_AIRCAST = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M2 16.1A5 5 0 0 1 5.9 20M2 12.05A9 9 0 0 1 9.95 20M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/><line x1="2" y1="20" x2="2.01" y2="20"/></svg>';

function isSpanishKidsChannel(ch) {
  if (!ch) return false;
  var id = String(ch.id || '').toLowerCase();
  if (id === 'tdt-clan' || id === 'tdt-boing') return true;
  var name = String(ch.name || '').toLowerCase();
  var net = String(ch.network || '').toLowerCase();
  if (/clan|boing|disney\s*(?:channel|jr|junior)|nickelodeon|nick\s*jr|canal\s*panda|babytv/i.test(name + ' ' + net)) {
    var lang = String(ch.lang || ch.langCode || '').toUpperCase();
    var cCode = String(ch.countryCode || '').toLowerCase();
    if (!lang || lang === 'ES' || cCode === 'es' || id.indexOf('tdt-') === 0) return true;
  }
  return false;
}

function isExcludedKidsChannel(ch) {
  if (!ch) return false;
  var cat = String(ch.category || '').toLowerCase();
  if (cat === 'kids_world' && !isSpanishKidsChannel(ch)) return true;
  return false;
}

function getChannelPriorityRank(ch) {
  var id = String(ch.id || '').toLowerCase();
  var cat = String(ch.category || '').toLowerCase();
  var flagshipIds = {
    'tdt-la1': 1,
    'tdt-la2': 2,
    'tdt-antena3': 3,
    'tdt-cuatro': 4,
    'tdt-telecinco': 5,
    'tdt-lasexta': 6,
    'dazn-laliga': 7,
    'mplus-laliga': 8,
    'mplus-canal': 9,
    'mplus-champions': 10,
    'dazn-1': 11,
    'dazn-2': 12,
    'dazn-f1': 13,
    'mplus-vamos': 14,
    'mplus-hypermotion': 15,
    'tdt-teledeporte': 16,
    'tdt-24h': 17,
    'tdt-neox': 18,
    'tdt-nova': 19,
    'tdt-mega': 20,
    'tdt-atreseries': 21,
    'tdt-fdf': 22,
    'tdt-divinity': 23,
    'tdt-energy': 24,
    'tdt-bemad': 25
  };
  if (flagshipIds[id]) return flagshipIds[id];
  if (cat === 'generalistas') return 30 + (ch.dial || 50);
  if (cat === 'dazn') return 60 + (ch.dial || 50);
  if (cat === 'movistar') return 80 + (ch.dial || 50);
  if (cat === 'noticias_deportes') return 140 + (ch.dial || 50);
  if (cat === 'entretenimiento') return 170 + (ch.dial || 50);
  if (cat === 'cine_series') return 210 + (ch.dial || 50);
  if (cat === 'documentales') return 250 + (ch.dial || 50);
  if (cat === 'infantil_autonomicas') return 280 + (ch.dial || 50);
  return 500 + (ch.dial || 99);
}

function mergeTvLiveCatalog() {
  var base = Array.isArray(catalogData.tdtBase) ? catalogData.tdtBase : [];
  var world = Array.isArray(catalogData.worldTv) ? catalogData.worldTv : [];
  var merged = [];
  var seen = {};
  var i;
  for (i = 0; i < base.length; i++) {
    if (base[i] && base[i].id && !seen[base[i].id] && !isExcludedKidsChannel(base[i])) {
      seen[base[i].id] = true;
      merged.push(base[i]);
    }
  }
  for (i = 0; i < world.length; i++) {
    if (world[i] && world[i].id && !seen[world[i].id] && !isExcludedKidsChannel(world[i])) {
      seen[world[i].id] = true;
      merged.push(world[i]);
    }
  }
  merged.sort(function (a, b) {
    return getChannelPriorityRank(a) - getChannelPriorityRank(b);
  });
  catalogData.tdt = merged;
}

function channelMatchesCategoryFilter(c, filterKey) {
  if (!filterKey || filterKey === 'all') return true;
  var cat = c.category || '';
  if (filterKey === 'es_priority') {
    return cat === 'generalistas' || cat === 'noticias_deportes' || cat === 'entretenimiento' || cat === 'dazn' || cat === 'movistar' || cat === 'cine_series' || cat === 'documentales' || cat === 'infantil_autonomicas';
  }
  if (filterKey === 'es_tdt') {
    return cat === 'generalistas' || cat === 'noticias_deportes' || cat === 'entretenimiento';
  }
  if (filterKey === 'es_sports') return cat === 'dazn' || cat === 'movistar';
  if (filterKey === 'es_docs_cine') return cat === 'cine_series' || cat === 'documentales';
  if (filterKey === 'es_regional') return cat === 'infantil_autonomicas';
  if (filterKey === 'world_cricket') return cat === 'world_cricket';
  if (filterKey === 'bein_arabic') return cat === 'bein_arabic';
  if (filterKey === 'marruecos') return cat === 'marruecos';
  if (filterKey === 'elahmad_mena') return cat === 'elahmad_mena';
  if (filterKey === 'adrar_europa') {
    if (cat !== 'adrar_europa') return false;
    if (activeAdrarCountry && activeAdrarCountry !== 'all') {
      return String(c.countryCode || '').toLowerCase() === activeAdrarCountry;
    }
    return true;
  }
  if (filterKey === 'documentales') return cat === 'documentales';
  if (filterKey === 'usa_tv') return cat === 'usa_tv';
  if (filterKey === 'europa_tv') return cat === 'europa_tv';
  if (filterKey === 'noticias_intl') return cat === 'noticias_intl';
  if (filterKey === 'uk_sports') return cat === 'uk_sports';
  if (filterKey === 'china_football') return cat === 'china_football';
  if (filterKey === 'intl_sports') return cat === 'espn' || cat === 'dsports' || cat === 'beinsports' || cat === 'tnt_space';
  if (filterKey === 'cine') return cat === 'cine_series';
  if (filterKey === 'famelack_movies') return cat === 'famelack_movies';
  return cat === filterKey;
}

function filterTdtChannels(filterKey, overrideQuery) {
  var all = catalogData.tdt || [];
  var rawQ = overrideQuery !== undefined ? overrideQuery : activeLiveSearch;
  var q = String(rawQ || '').replace(/^\s+|\s+$/g, '').toLowerCase();
  var out = [];
  for (var i = 0; i < all.length; i++) {
    var c = all[i];
    if (!channelMatchesCategoryFilter(c, filterKey)) continue;
    if (q) {
      var chEpg = catalogData.epg ? catalogData.epg[c.id] : null;
      var epgTitle = chEpg && chEpg.now && chEpg.now.title ? chEpg.now.title.toLowerCase() : '';
      var hay =
        (c.name ? c.name.toLowerCase() : '') + ' ' +
        (c.network ? c.network.toLowerCase() : '') + ' ' +
        (c.dial ? String(c.dial) : '') + ' ' +
        (c.category ? String(c.category).toLowerCase() : '') + ' ' +
        (c.countryCode ? String(c.countryCode).toLowerCase() : '') + ' ' +
        epgTitle;
      if (hay.indexOf(q) === -1) continue;
    }
    out.push(c);
  }
  return out;
}

function buildCardButton(item, kind) {
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = kind === 'tdt' ? 'tv-card channel-card' : 'tv-card';
  btn.tabIndex = 0;

  if (kind === 'tdt') {
    btn.setAttribute('data-tdt-id', item.id);
    var dialText = item.dial ? tvT('dialPrefix') + item.dial : (item.network || tvT('liveNow'));
    var grad = getChannelBrandGradient(item);
    var chEpg = catalogData.epg ? catalogData.epg[item.id] : null;
    var nowTitle = chEpg && chEpg.now ? chEpg.now.title : (item.network || tvT('broadcast247'));
    var pct = chEpg && typeof chEpg.progressPct === 'number' ? Math.max(6, Math.min(100, chEpg.progressPct)) : 35;
    var logoHtml = item.logoUrl
      ? '<img class="tv-channel-logo-img" src="' + escapeHtml(item.logoUrl) + '" alt="' + escapeHtml(item.name || 'TV') + '" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\';if(this.nextSibling)this.nextSibling.style.display=\'block\';" /><div class="tv-channel-mark" style="display:none;">' + escapeHtml(item.shortMark || item.name || 'TV') + '</div>'
      : '<div class="tv-channel-mark">' + escapeHtml(item.shortMark || item.name || 'TV') + '</div>';

    btn.innerHTML =
      '<div class="tv-channel-stage" style="background:' + grad + ';">' +
      '<div class="tv-channel-stage-top">' +
      '<span class="tv-channel-dial">' + escapeHtml(dialText) + '</span>' +
      '<span class="tv-channel-live"><span class="tv-live-dot"></span>' + escapeHtml(tvT('liveBadge')) + '</span>' +
      '</div>' +
      '<div class="tv-channel-logo-stage">' + logoHtml + '</div>' +
      '</div>' +
      '<div class="tv-card-body">' +
      '<div class="tv-card-title">' + escapeHtml(item.name) + '</div>' +
      '<div class="tv-channel-epg-now">' + escapeHtml(nowTitle) + '</div>' +
      '<div class="tv-channel-epg-bar"><div class="tv-channel-epg-fill" style="width:' + pct + '%;"></div></div>' +
      '</div>';

    btn.onfocus = function () {
      if (tvPrewarmTimer) clearTimeout(tvPrewarmTimer);
      tvPrewarmTimer = setTimeout(function () {
        if (typeof prewarmTdtChannelOnTv === 'function') {
          prewarmTdtChannelOnTv(item, 0);
        }
      }, 240);
    };
    btn.onclick = function () {
      lastHubFocusedEl = btn;
      unlockAudio();
      playTdtChannelOnTv(item, 0);
    };
  } else {
    var isTv = item.mediaType === 'tv';
    var metaParts = [];
    if (item.seasonNumber) metaParts.push('T' + item.seasonNumber);
    else metaParts.push(isTv ? tvT('seriesLabel') : tvT('movieLabel'));
    if (item.year && item.year !== 'HD') metaParts.push(item.year);
    if (item.rating) metaParts.push(item.rating + '/10');

    btn.innerHTML =
      '<div class="tv-card-poster-wrap">' +
      '<img class="tv-card-poster" src="' + escapeHtml(item.poster || '/icon.svg') + '" alt="" loading="lazy" onerror="this.style.display=\'none\';if(this.nextSibling)this.nextSibling.style.display=\'flex\';" />' +
      '<div class="tv-card-poster-fallback">' + escapeHtml(item.title) + '</div>' +
      '<div class="tv-card-poster-grad"></div>' +
      '</div>' +
      '<div class="tv-card-body">' +
      '<div class="tv-card-title">' + escapeHtml(item.title) + '</div>' +
      '<div class="tv-card-meta">' + escapeHtml(metaParts.join(' · ')) + '</div>' +
      '</div>';
    btn.onclick = function () {
      lastHubFocusedEl = btn;
      unlockAudio();
      if (isTv) openSeriesModalOnTv(item);
      else playMovieOnTv(item);
    };
  }
  return btn;
}

function appendSection(parent, title, subtitle, items, kind, useGrid, maxOverride) {
  if (!items || !items.length) return;
  var sec = document.createElement('div');
  sec.className = 'tv-section';
  var head = document.createElement('div');
  head.className = 'tv-section-head';
  head.innerHTML =
    '<div class="tv-section-title">' + escapeHtml(title) + '</div>' +
    '<div class="tv-section-sub">' + escapeHtml(subtitle) + '</div>';
  sec.appendChild(head);

  var list = document.createElement('div');
  list.className = useGrid ? 'tv-grid' : 'tv-rail';
  var limit = useGrid
    ? (typeof maxOverride === 'number' && maxOverride > 0 ? Math.min(maxOverride, items.length) : items.length)
    : Math.min(14, items.length);
  var frag = document.createDocumentFragment();
  for (var i = 0; i < limit; i++) {
    frag.appendChild(buildCardButton(items[i], kind));
  }
  list.appendChild(frag);
  sec.appendChild(list);
  parent.appendChild(sec);
}

function updateStageHeaderTitle(tabKey) {
  var map = {
    search: 'tabSearch',
    home: 'tabHome',
    tdt: 'tabTdt',
    futbol: 'tabFutbol',
    champions: 'tabChampions',
    releases: 'tabReleases',
    movies: 'tabMovies',
    series: 'tabSeries',
    anime: 'tabAnime',
    kids: 'tabKids',
    games: 'tabGames',
    aircast: 'tabAirCast'
  };
  if (tvStageTitleEl && map[tabKey]) {
    tvStageTitleEl.textContent = tvT(map[tabKey]);
  }
}

function selectHubTabProgrammatic(tabKey, filterKey) {
  var tabBtns = document.querySelectorAll('#hub-nav-tabs .hub-tab-btn');
  for (var k = 0; k < tabBtns.length; k++) {
    var dk = tabBtns[k].getAttribute('data-tab');
    var cls = dk === 'search' ? 'hub-tab-btn rail-item search-left-btn' : 'hub-tab-btn rail-item';
    if (dk === tabKey) cls += ' active';
    tabBtns[k].className = cls;
  }
  activeHubTab = tabKey;
  if (filterKey) {
    activeLiveFilter = filterKey;
    activeLiveVisibleLimit = 36;
  }
  if (hubScrollBody) hubScrollBody.scrollTop = 0;
  renderHubContent();
}

function buildQuickActionDock() {
  var dock = document.createElement('div');
  dock.className = 'tv-quick-dock';
  var resumeCh = typeof getLastWatchedChannelObj === 'function' ? getLastWatchedChannelObj() : null;
  var html = '';
  if (resumeCh) {
    html += '<button type="button" class="tv-quick-btn resume-channel" id="btn-quick-resume" tabindex="0">' + SVG_ICON_PLAY + '<span>' + escapeHtml(tvT('quickResumePre') + resumeCh.name) + '</span></button>';
  }
  html +=
    '<button type="button" class="tv-quick-btn featured" id="btn-quick-futbol" tabindex="0">' + SVG_ICON_SPORTS + '<span>' + escapeHtml(tvT('quickFutbolBtn')) + '</span></button>' +
    '<button type="button" class="tv-quick-btn featured" id="btn-quick-champions" tabindex="0">' + SVG_ICON_SPORTS + '<span>' + escapeHtml(tvT('quickChampionsBtn')) + '</span></button>' +
    '<button type="button" class="tv-quick-btn featured" id="btn-quick-tdt" tabindex="0">' + SVG_ICON_TV + '<span>' + escapeHtml(tvT('quickTdtBtn')) + '</span></button>' +
    '<button type="button" class="tv-quick-btn featured" id="btn-quick-sports" tabindex="0">' + SVG_ICON_SPORTS + '<span>' + escapeHtml(tvT('quickSportsBtn')) + '</span></button>' +
    '<button type="button" class="tv-quick-btn featured" id="btn-quick-kids" tabindex="0">' + SVG_ICON_KIDS + '<span>' + escapeHtml(tvT('quickKidsBtn')) + '</span></button>' +
    '<button type="button" class="tv-quick-btn featured" id="btn-quick-games" tabindex="0">' + SVG_ICON_GAMES + '<span>' + escapeHtml(tvT('quickGamesBtn')) + '</span></button>' +
    '<button type="button" class="tv-quick-btn featured" id="btn-quick-aircast" tabindex="0">' + SVG_ICON_AIRCAST + '<span>' + escapeHtml(tvT('quickAirCastBtn')) + '</span></button>' +
    '<button type="button" class="tv-quick-btn" id="btn-quick-search" tabindex="0">' + SVG_ICON_SEARCH + '<span>' + escapeHtml(tvT('quickSearchBtn')) + '</span></button>' +
    '<button type="button" class="tv-quick-btn" id="btn-quick-pair" tabindex="0">' + SVG_ICON_PHONE + '<span>' + escapeHtml(tvT('quickPairBtn')) + '</span></button>';
  dock.innerHTML = html;

  setTimeout(function () {
    var bRes = document.getElementById('btn-quick-resume');
    var bFut = document.getElementById('btn-quick-futbol');
    var bChp = document.getElementById('btn-quick-champions');
    var bTdt = document.getElementById('btn-quick-tdt');
    var bSpr = document.getElementById('btn-quick-sports');
    var bKid = document.getElementById('btn-quick-kids');
    var bGam = document.getElementById('btn-quick-games');
    var bAir = document.getElementById('btn-quick-aircast');
    var bSrc = document.getElementById('btn-quick-search');
    var bPr = document.getElementById('btn-quick-pair');
    if (bRes && resumeCh) {
      bRes.onclick = function () {
        lastHubFocusedEl = bRes;
        unlockAudio();
        playTdtChannelOnTv(resumeCh, 0);
      };
    }
    if (bFut) bFut.onclick = function () { selectHubTabProgrammatic('futbol'); };
    if (bChp) bChp.onclick = function () { selectHubTabProgrammatic('champions'); };
    if (bTdt) bTdt.onclick = function () { selectHubTabProgrammatic('tdt', 'es_tdt'); };
    if (bSpr) bSpr.onclick = function () { selectHubTabProgrammatic('tdt', 'es_sports'); };
    if (bKid) bKid.onclick = function () { selectHubTabProgrammatic('kids'); };
    if (bGam) bGam.onclick = function () { selectHubTabProgrammatic('games'); };
    if (bAir) bAir.onclick = function () { selectHubTabProgrammatic('aircast'); };
    if (bSrc) bSrc.onclick = function () { selectHubTabProgrammatic('search'); };
    if (bPr) bPr.onclick = function () { switchTvScreen('pairing'); };
  }, 0);
  return dock;
}

function buildHeroCard(featured, showLiveShortcut) {
  if (!featured) return null;
  var hero = document.createElement('div');
  hero.className = 'tv-hero';
  var bgSrc = featured.backdrop || featured.poster || '';
  var posterSrc = featured.poster || featured.backdrop || '';
  var isTv = featured.mediaType === 'tv';
  var metaStr = (isTv ? tvT('heroSeriesMeta') : tvT('heroMovieMeta')) +
    (featured.year ? ' · ' + featured.year : '') +
    (featured.rating ? ' · ★ ' + featured.rating : '');
  hero.innerHTML =
    (bgSrc ? '<img class="tv-hero-bg" src="' + escapeHtml(bgSrc) + '" alt="" />' : '') +
    '<div class="tv-hero-grad"></div>' +
    '<div class="tv-hero-content">' +
    '<div class="tv-hero-meta">' + escapeHtml(metaStr) + '</div>' +
    '<h1 class="tv-hero-title">' + escapeHtml(featured.title) + '</h1>' +
    '<p class="tv-hero-desc">' + escapeHtml(featured.overview || tvT('heroDescFallback')) + '</p>' +
    '<div class="tv-hero-btns">' +
    '<button type="button" class="tv-btn-primary" id="btn-hero-play" tabindex="0">' + SVG_ICON_PLAY + '<span>' + escapeHtml(isTv ? tvT('heroWatchSeasons') : tvT('heroPlayNow')) + '</span></button>' +
    (showLiveShortcut ? '<button type="button" class="tv-btn" id="btn-hero-live" tabindex="0">' + escapeHtml(tvT('heroLiveAction')) + '</button>' : '') +
    '<button type="button" class="tv-btn" id="btn-hero-surprise" tabindex="0">' + escapeHtml(tvT('heroSurprise')) + '</button>' +
    '</div></div>' +
    (posterSrc ? '<div class="tv-hero-poster-wrap"><img class="tv-hero-poster-img" src="' + escapeHtml(posterSrc) + '" alt="" /></div>' : '');

  setTimeout(function () {
    var pBtn = document.getElementById('btn-hero-play');
    var lBtn = document.getElementById('btn-hero-live');
    var sBtn = document.getElementById('btn-hero-surprise');
    if (pBtn) {
      pBtn.onclick = function () {
        lastHubFocusedEl = pBtn;
        unlockAudio();
        if (isTv) openSeriesModalOnTv(featured);
        else playMovieOnTv(featured);
      };
    }
    if (lBtn) {
      lBtn.onclick = function () {
        selectHubTabProgrammatic('tdt', 'es_priority');
      };
    }
    if (sBtn) {
      sBtn.onclick = function () {
        lastHubFocusedEl = sBtn;
        unlockAudio();
        var pool = catalogData.movies.concat(catalogData.series, catalogData.anime, catalogData.cinemaReleases);
        if (!pool.length) return;
        var pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick.mediaType === 'tv') openSeriesModalOnTv(pick);
        else playMovieOnTv(pick);
      };
    }
  }, 0);
  return hero;
}

function renderLiveChannelGridInto(containerEl) {
  if (!containerEl) return;
  containerEl.innerHTML = '';
  var filteredList = filterTdtChannels(activeLiveFilter);
  var limitToUse = activeLiveSearch ? filteredList.length : Math.min(activeLiveVisibleLimit, filteredList.length);
  var subtitleStr =
    limitToUse < filteredList.length
      ? tvT('showingPrefix') + limitToUse + ' / ' + filteredList.length + tvT('liveGridSubSuffix')
      : filteredList.length + tvT('liveGridSubSuffix');
  appendSection(
    containerEl,
    tvT('liveGridTitle'),
    subtitleStr,
    filteredList,
    'tdt',
    true,
    limitToUse
  );

  if (limitToUse < filteredList.length) {
    var moreWrap = document.createElement('div');
    moreWrap.style.cssText = 'display:flex;justify-content:center;padding:8px 0 28px 0;';
    var moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'tv-btn-primary accent-purple';
    moreBtn.tabIndex = 0;
    moreBtn.textContent = tvT('loadMoreChannels') + ' (' + (filteredList.length - limitToUse) + ')';
    moreBtn.onclick = function () {
      activeLiveVisibleLimit += 36;
      renderLiveChannelGridInto(containerEl);
    };
    moreWrap.appendChild(moreBtn);
    containerEl.appendChild(moreWrap);
  }
}

function renderSearchInstantChannels(stripEl, queryStr) {
  if (!stripEl) return;
  stripEl.innerHTML = '';
  var clean = String(queryStr || '').replace(/^\s+|\s+$/g, '');
  if (!clean) return;
  var matches = filterTdtChannels('all', clean);
  if (!matches.length) return;
  appendSection(stripEl, tvT('searchInstantLiveTitle'), matches.length + ' · ' + tvT('liveBadge'), matches.slice(0, 12), 'tdt', false);
}

function runTvSearch(queryStr) {
  var clean = String(queryStr || '').replace(/^\s+|\s+$/g, '');
  catalogData.searchQuery = clean;
  if (!clean) {
    catalogData.searchResults = [];
    renderHubContent();
    return;
  }
  catalogData.searching = true;
  renderHubContent();

  var done = 0;
  var collected = [];
  var channelMatches = filterTdtChannels('all', clean);
  for (var c = 0; c < Math.min(18, channelMatches.length); c++) {
    collected.push({ _isTdt: true, tdt: channelMatches[c] });
  }
  function finishOne() {
    done++;
    if (done < 2) return;
    catalogData.searching = false;
    catalogData.searchResults = collected;
    renderHubContent(true);
  }
  xhrJson('GET', '/api/catalog/movies?query=' + encodeURIComponent(clean) + '&page=1&lang=' + encodeURIComponent(activeTvLang), null, function (_e, d) {
    if (d && Array.isArray(d.movies)) {
      for (var i = 0; i < Math.min(12, d.movies.length); i++) collected.push(d.movies[i]);
    }
    finishOne();
  });
  xhrJson('GET', '/api/catalog/series?query=' + encodeURIComponent(clean) + '&lang=' + encodeURIComponent(activeTvLang) + '&page=1', null, function (_e, d) {
    if (d && Array.isArray(d.series)) {
      for (var i = 0; i < Math.min(12, d.series.length); i++) collected.push(d.series[i]);
    }
    finishOne();
  });
}

function renderHubContent(focusFirstResult) {
  if (!hubDynamicContent) return;
  updateStageHeaderTitle(activeHubTab);
  hubDynamicContent.innerHTML = '';

  if (activeHubTab === 'search') {
    var panel = document.createElement('div');
    panel.className = 'tv-search-panel';
    panel.innerHTML =
      '<form id="tv-search-form" class="tv-search-row">' +
      '<input type="text" id="tv-search-input" class="tv-search-input" placeholder="' + escapeHtml(tvT('searchPh')) + '" value="' + escapeHtml(catalogData.searchQuery) + '" tabindex="0" />' +
      '<button type="submit" class="tv-btn-primary" tabindex="0">' + escapeHtml(tvT('searchSubmit')) + '</button>' +
      '</form>' +
      '<div class="tv-chips-row">' +
      '<button type="button" class="tv-chip-btn" data-q="DAZN LaLiga" tabindex="0">DAZN LaLiga</button>' +
      '<button type="button" class="tv-chip-btn" data-q="Movistar LaLiga" tabindex="0">Movistar LaLiga</button>' +
      '<button type="button" class="tv-chip-btn" data-q="M+ Liga de Campeones" tabindex="0">M+ Champions</button>' +
      '<button type="button" class="tv-chip-btn" data-q="La 1" tabindex="0">La 1 HD</button>' +
      '<button type="button" class="tv-chip-btn" data-q="Antena 3" tabindex="0">Antena 3</button>' +
      '<button type="button" class="tv-chip-btn" data-q="Telecinco" tabindex="0">Telecinco</button>' +
      '<button type="button" class="tv-chip-btn" data-q="DAZN F1" tabindex="0">DAZN F1</button>' +
      '<button type="button" class="tv-chip-btn" data-q="El Chiringuito" tabindex="0">El Chiringuito</button>' +
      '<button type="button" class="tv-chip-btn" data-q="Solo Leveling" tabindex="0">Solo Leveling</button>' +
      '</div>';
    hubDynamicContent.appendChild(panel);

    var instantLiveStrip = document.createElement('div');
    instantLiveStrip.id = 'tv-search-live-strip';
    hubDynamicContent.appendChild(instantLiveStrip);

    setTimeout(function () {
      var sForm = document.getElementById('tv-search-form');
      var sInput = document.getElementById('tv-search-input');
      if (sForm && sInput) {
        sInput.oninput = function () {
          var val = sInput.value || '';
          catalogData.searchQuery = val;
          if (tvSearchDebounce) clearTimeout(tvSearchDebounce);
          tvSearchDebounce = setTimeout(function () {
            renderSearchInstantChannels(document.getElementById('tv-search-live-strip'), val);
          }, 140);
        };
        sForm.onsubmit = function (ev) {
          if (ev && ev.preventDefault) ev.preventDefault();
          runTvSearch(sInput.value);
          return false;
        };
      }
      var chips = panel.querySelectorAll('.tv-chip-btn');
      for (var c = 0; c < chips.length; c++) {
        (function (chip) {
          chip.onclick = function () {
            runTvSearch(chip.getAttribute('data-q'));
          };
        })(chips[c]);
      }
      if (!focusFirstResult && sInput && activeScreen === 'hub' && document.activeElement === document.body) {
        sInput.focus();
      }
    }, 0);

    if (catalogData.searching) {
      var ld = document.createElement('div');
      ld.style.cssText = 'padding:34px;text-align:center;color:#c8c8d8;font-size:18px;font-weight:700;';
      ld.textContent = tvT('searching');
      hubDynamicContent.appendChild(ld);
      return;
    }

    if (catalogData.searchResults.length > 0) {
      var mixedSec = document.createElement('div');
      mixedSec.className = 'tv-section';
      mixedSec.innerHTML = '<div class="tv-section-head"><div class="tv-section-title">' + escapeHtml(tvT('searchResultsFor')) + ' "' + escapeHtml(catalogData.searchQuery) + '"</div></div>';
      var grid = document.createElement('div');
      grid.className = 'tv-grid';
      for (var r = 0; r < catalogData.searchResults.length; r++) {
        var resItem = catalogData.searchResults[r];
        if (resItem._isTdt) grid.appendChild(buildCardButton(resItem.tdt, 'tdt'));
        else grid.appendChild(buildCardButton(resItem, 'media'));
      }
      mixedSec.appendChild(grid);
      hubDynamicContent.appendChild(mixedSec);
      if (focusFirstResult) {
        setTimeout(function () {
          var firstRes = grid.querySelector('.tv-card');
          if (firstRes && firstRes.focus) firstRes.focus();
        }, 40);
      }
    } else if (catalogData.searchQuery) {
      renderSearchInstantChannels(instantLiveStrip, catalogData.searchQuery);
    }
    return;
  }

  if (activeHubTab === 'home') {
    var featured = catalogData.cinemaReleases[0] || catalogData.movies[0] || catalogData.newSeasons[0];
    var hero = buildHeroCard(featured, true);
    if (hero) hubDynamicContent.appendChild(hero);
    hubDynamicContent.appendChild(buildQuickActionDock());

    var spainTdtList = filterTdtChannels('es_tdt');
    var daznMovistarList = filterTdtChannels('es_sports');
    if (spainTdtList.length > 0) {
      appendSection(hubDynamicContent, tvT('secTdtEsTitle'), tvT('secTdtEsSub'), spainTdtList, 'tdt', false);
    }
    if (daznMovistarList.length > 0) {
      appendSection(hubDynamicContent, tvT('secSportsEsTitle'), tvT('secSportsEsSub'), daznMovistarList, 'tdt', false);
    }
    if (!spainTdtList.length && !daznMovistarList.length && catalogData.tdt.length > 0) {
      appendSection(hubDynamicContent, tvT('secLiveTitle'), tvT('secLiveSub'), catalogData.tdt, 'tdt', false);
    }

    appendSection(hubDynamicContent, tvT('secReleasesTitle'), tvT('secReleasesSub'), catalogData.cinemaReleases, 'media', false);
    appendSection(hubDynamicContent, tvT('secSeasonsTitle'), tvT('secSeasonsSub'), catalogData.newSeasons, 'media', false);
    appendSection(hubDynamicContent, tvT('secMoviesTitle'), tvT('secMoviesSub'), catalogData.movies, 'media', false);
    if (catalogData.kidsMovies && catalogData.kidsMovies.length > 0) {
      appendSection(hubDynamicContent, 'Niños en Español · Cine Familiar', 'Películas de animación y dibujos en castellano', catalogData.kidsMovies, 'media', false);
    }
    appendSection(hubDynamicContent, tvT('secAnimeTitle'), tvT('secAnimeSub'), catalogData.anime, 'media', false);
  } else if (activeHubTab === 'tdt') {
    var searchPanel = document.createElement('div');
    searchPanel.className = 'tv-search-panel';
    searchPanel.innerHTML =
      '<form id="tv-live-search-form" class="tv-search-row" style="margin-bottom:0;">' +
      '<input type="text" id="tv-live-search-input" class="tv-search-input" placeholder="' + escapeHtml(tvT('liveSearchPh')) + '" value="' + escapeHtml(activeLiveSearch) + '" tabindex="0" />' +
      '<button type="submit" class="tv-btn-primary" style="margin-right:10px;" tabindex="0">' + escapeHtml(tvT('searchSubmit')) + '</button>' +
      (activeLiveSearch ? '<button type="button" id="btn-live-search-clear" class="tv-btn" tabindex="0">' + escapeHtml(tvT('liveSearchClear')) + '</button>' : '') +
      '</form>';
    hubDynamicContent.appendChild(searchPanel);

    var filters = [
      { key: 'es_priority', label: tvT('filterEsPriority') },
      { key: 'es_tdt', label: tvT('filterEsTdt') },
      { key: 'es_sports', label: tvT('filterEsSports') },
      { key: 'es_docs_cine', label: tvT('filterEsDocsCine') },
      { key: 'es_regional', label: tvT('filterRegionalEs') },
      { key: 'all', label: tvT('filterAll') + ' (' + catalogData.tdt.length + ')' },
      { key: 'uk_sports', label: tvT('filterUkSports') },
      { key: 'bein_arabic', label: tvT('filterBeinAr') },
      { key: 'marruecos', label: tvT('filterMarruecos') },
      { key: 'europa_tv', label: tvT('filterEuropa') },
      { key: 'adrar_europa', label: tvT('filterAdrarEuropa') },
      { key: 'usa_tv', label: tvT('filterUsa') },
      { key: 'noticias_intl', label: tvT('filterNoticias') },
      { key: 'intl_sports', label: tvT('filterIntlSports') },
      { key: 'china_football', label: tvT('filterChina') },
      { key: 'elahmad_mena', label: tvT('filterElahmadMena') },
      { key: 'famelack_movies', label: tvT('filterFamelackMovies') },
      { key: 'world_cricket', label: tvT('filterWorldCricket') }
    ];
    var filterRow = document.createElement('div');
    filterRow.className = 'tv-filter-row';
    for (var f = 0; f < filters.length; f++) {
      (function (fObj) {
        var fb = document.createElement('button');
        fb.type = 'button';
        fb.className = 'tv-filter-pill' + (activeLiveFilter === fObj.key ? ' active' : '');
        fb.textContent = fObj.label;
        fb.tabIndex = 0;
        fb.setAttribute('data-filter', fObj.key);
        fb.onclick = function () {
          activeLiveFilter = fObj.key;
          activeLiveVisibleLimit = 36;
          if (fObj.key !== 'adrar_europa') activeAdrarCountry = 'all';
          renderHubContent();
          setTimeout(function () {
            var activePill = hubDynamicContent.querySelector('.tv-filter-pill[data-filter="' + fObj.key + '"]');
            if (activePill && activePill.focus) activePill.focus();
          }, 20);
        };
        filterRow.appendChild(fb);
      })(filters[f]);
    }
    hubDynamicContent.appendChild(filterRow);

    if (activeLiveFilter === 'adrar_europa') {
      var countries = [
        { code: 'all', label: tvT('filterAll') },
        { code: 'es', label: 'ES' },
        { code: 'fr', label: 'FR' },
        { code: 'de', label: 'DE' },
        { code: 'it', label: 'IT' },
        { code: 'tr', label: 'TR' },
        { code: 'uk', label: 'UK' },
        { code: 'pt', label: 'PT' },
        { code: 'nl', label: 'NL' },
        { code: 'be', label: 'BE' },
        { code: 'ru', label: 'RU' }
      ];
      var subRow = document.createElement('div');
      subRow.className = 'tv-filter-row';
      for (var ac = 0; ac < countries.length; ac++) {
        (function (cObj) {
          var cb = document.createElement('button');
          cb.type = 'button';
          cb.className = 'tv-filter-pill' + (activeAdrarCountry === cObj.code ? ' active' : '');
          cb.textContent = cObj.label;
          cb.tabIndex = 0;
          cb.setAttribute('data-country', cObj.code);
          cb.onclick = function () {
            activeAdrarCountry = cObj.code;
            activeLiveVisibleLimit = 36;
            renderHubContent();
            setTimeout(function () {
              var activeC = hubDynamicContent.querySelector('.tv-filter-pill[data-country="' + cObj.code + '"]');
              if (activeC && activeC.focus) activeC.focus();
            }, 20);
          };
          subRow.appendChild(cb);
        })(countries[ac]);
      }
      hubDynamicContent.appendChild(subRow);
    }

    var resultsWrap = document.createElement('div');
    resultsWrap.id = 'tv-live-results-wrap';
    hubDynamicContent.appendChild(resultsWrap);
    renderLiveChannelGridInto(resultsWrap);

    setTimeout(function () {
      var lForm = document.getElementById('tv-live-search-form');
      var lInput = document.getElementById('tv-live-search-input');
      var lClear = document.getElementById('btn-live-search-clear');
      if (lForm && lInput) {
        lInput.oninput = function () {
          activeLiveSearch = lInput.value || '';
          activeLiveVisibleLimit = 36;
          if (tvLiveFilterDebounce) clearTimeout(tvLiveFilterDebounce);
          tvLiveFilterDebounce = setTimeout(function () {
            renderLiveChannelGridInto(document.getElementById('tv-live-results-wrap'));
          }, 150);
        };
        lForm.onsubmit = function (ev) {
          if (ev && ev.preventDefault) ev.preventDefault();
          activeLiveSearch = lInput.value || '';
          activeLiveVisibleLimit = 36;
          renderLiveChannelGridInto(document.getElementById('tv-live-results-wrap'));
          return false;
        };
      }
      if (lClear) {
        lClear.onclick = function () {
          activeLiveSearch = '';
          activeLiveVisibleLimit = 36;
          renderHubContent();
        };
      }
    }, 0);
  } else if (activeHubTab === 'futbol') {
    if (typeof window.renderTvFutbolInto === 'function') {
      window.renderTvFutbolInto(hubDynamicContent);
    }
  } else if (activeHubTab === 'champions') {
    if (typeof window.renderTvChampionsInto === 'function') {
      window.renderTvChampionsInto(hubDynamicContent);
    }
  } else if (activeHubTab === 'releases') {
    var rHero = buildHeroCard(catalogData.cinemaReleases[0] || catalogData.newSeasons[0], false);
    if (rHero) hubDynamicContent.appendChild(rHero);
    appendSection(hubDynamicContent, tvT('secReleasesTitle'), tvT('releasesAllSub'), catalogData.cinemaReleases, 'media', true);
    appendSection(hubDynamicContent, tvT('seasonsAllTitle'), tvT('seasonsAllSub'), catalogData.newSeasons, 'media', true);
  } else if (activeHubTab === 'movies') {
    var mHero = buildHeroCard(catalogData.movies[0] || catalogData.cinemaReleases[0], false);
    if (mHero) hubDynamicContent.appendChild(mHero);
    appendSection(hubDynamicContent, tvT('moviesCatalogTitle'), tvT('moviesCatalogSub'), catalogData.movies, 'media', true);
  } else if (activeHubTab === 'series') {
    var sHero = buildHeroCard(catalogData.series[0] || catalogData.newSeasons[0], false);
    if (sHero) hubDynamicContent.appendChild(sHero);
    appendSection(hubDynamicContent, tvT('seriesCatalogTitle'), tvT('seriesCatalogSub'), catalogData.series, 'media', true);
  } else if (activeHubTab === 'anime') {
    var aHero = buildHeroCard(catalogData.anime[0], false);
    if (aHero) hubDynamicContent.appendChild(aHero);
    appendSection(hubDynamicContent, tvT('secAnimeTitle'), tvT('animeCatalogSub'), catalogData.anime, 'media', true);
  } else if (activeHubTab === 'kids') {
    renderSpanishKidsHubInto(hubDynamicContent);
  } else if (activeHubTab === 'games') {
    if (typeof window.renderTvGamesCatalogInto === 'function') {
      window.renderTvGamesCatalogInto(hubDynamicContent);
    } else if (typeof window.loadTvGamesBundle === 'function') {
      hubDynamicContent.innerHTML = '<div style="padding:32px;color:#a1a1aa;font-size:15px;">Cargando catálogo de juegos...</div>';
      window.loadTvGamesBundle(function () {
        if (activeHubTab === 'games' && typeof window.renderTvGamesCatalogInto === 'function') {
          hubDynamicContent.innerHTML = '';
          window.renderTvGamesCatalogInto(hubDynamicContent);
        }
      });
    }
  } else if (activeHubTab === 'aircast') {
    if (typeof window.renderTvAirCastInto === 'function') {
      window.renderTvAirCastInto(hubDynamicContent);
    } else if (typeof window.loadTvAirCastBundle === 'function') {
      hubDynamicContent.innerHTML = '<div style="padding:32px;color:#a1a1aa;font-size:15px;">Cargando Riffan AirCast...</div>';
      window.loadTvAirCastBundle(function () {
        if (activeHubTab === 'aircast' && typeof window.renderTvAirCastInto === 'function') {
          hubDynamicContent.innerHTML = '';
          window.renderTvAirCastInto(hubDynamicContent);
        }
      });
    }
  }
}

function renderSpanishKidsHubInto(container) {
  var kidsCh = [];
  var allLive = catalogData.tdt || [];
  for (var i = 0; i < allLive.length; i++) {
    if (isSpanishKidsChannel(allLive[i])) kidsCh.push(allLive[i]);
  }

  var banner = document.createElement('div');
  banner.className = 'tv-kids-hero-banner';
  banner.innerHTML =
    '<div class="tv-kids-hero-copy">' +
    '<div class="tv-kids-pill">SECCIÓN INFANTIL · 100% EN ESPAÑOL</div>' +
    '<div class="tv-kids-title">Dibujos, Cine Familiar y Canales para Niños</div>' +
    '<div class="tv-kids-sub">Clan RTVE, Boing, las mejores películas Pixar/Disney y series infantiles siempre con títulos y audio en español.</div>' +
    '</div>' +
    '<div class="tv-kids-actions">' +
    (kidsCh[0] ? '<button type="button" class="tv-btn-primary" id="btn-kids-live-first" tabindex="0">Ver ' + escapeHtml(kidsCh[0].name) + '</button>' : '') +
    '<button type="button" class="tv-btn" id="btn-kids-open-games" tabindex="0">Juegos con Mando</button>' +
    '</div>';
  container.appendChild(banner);

  setTimeout(function () {
    var bLive = document.getElementById('btn-kids-live-first');
    var bGam = document.getElementById('btn-kids-open-games');
    if (bLive && kidsCh[0]) {
      bLive.onclick = function () {
        lastHubFocusedEl = bLive;
        unlockAudio();
        playTdtChannelOnTv(kidsCh[0], 0);
      };
    }
    if (bGam) {
      bGam.onclick = function () {
        selectHubTabProgrammatic('games');
      };
    }
  }, 0);

  if (kidsCh.length > 0) {
    appendSection(container, 'Canales Infantiles en Directo (Español)', 'Clan RTVE y Boing 24h en castellano', kidsCh, 'tdt', false);
  }

  // Top Kids TV Games + Magic Cam Party directly accessible inside the Kids section (100% Tizen WebKit -webkit-flex)
  var kidsGamesSec = document.createElement('section');
  kidsGamesSec.className = 'hub-section';
  kidsGamesSec.innerHTML =
    '<div class="hub-section-head"><div><h3 class="hub-section-title">Juegos Pro para Niños, Magic Cam y Aprende Flamenco</h3>' +
    '<p class="hub-section-sub">Cámara mágica del móvil en la tele + Aprende Flamenco (5–12 años, 1P/2P) + 5 juegos arcade con mando TV</p></div></div>' +
    '<div class="tv-kids-games-flex" style="display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;margin:0 -8px;"></div>';
  var kidsGamesRow = kidsGamesSec.querySelector('.tv-kids-games-flex');
  var topKids5 = [
    { id: 'magiccam', icon: '🎥✨', title: 'Magic Cam Party', sub: 'Cámara Móvil · Dibujos · Máscaras', bg: 'linear-gradient(135deg,#7c3aed,#ec4899)' },
    { id: 'flemishkids', icon: '🦁🇧🇪', title: 'Aprende Flamenco', sub: '5–12 Años · 1P/2P · Avatar y Voz', bg: 'linear-gradient(135deg,#eab308,#dc2626)' },
    { id: 'superkart', icon: '🏎️', title: 'Super Kart Aventura', sub: '4 Pilotos · 3 Circuitos · 5 Niveles', bg: 'linear-gradient(135deg,#ea580c,#b91c1c)' },
    { id: 'dinojump', icon: '🦖', title: 'Dino Salto Mundial', sub: '4 Héroes · 3 Mundos · 5 Niveles', bg: 'linear-gradient(135deg,#15803d,#0d9488)' },
    { id: 'oceanquest', icon: '🐬', title: 'Tesoro Submarino', sub: '4 Exploradores · 3 Océanos', bg: 'linear-gradient(135deg,#0284c7,#1d4ed8)' },
    { id: 'spacehero', icon: '🚀', title: 'Patrulla Galáctica', sub: '4 Naves · 3 Galaxias · Jefes', bg: 'linear-gradient(135deg,#7c3aed,#db2777)' },
    { id: 'farmmatch', icon: '🐥', title: 'Granja Memoria', sub: '4 Mascotas · 3 Colecciones', bg: 'linear-gradient(135deg,#db2777,#ea580c)' }
  ];
  for (var kg = 0; kg < topKids5.length; kg++) {
    (function (item) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'tv-game-card';
      card.tabIndex = 0;
      card.style.cssText = 'width:23.4%;min-width:210px;min-height:165px;margin:0 0.8% 14px 0.8%;padding:0;';
      card.innerHTML =
        '<div style="height:82px;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;font-size:44px;background:' + item.bg + ';">' + item.icon + '</div>' +
        '<div class="tv-game-card-body" style="padding:12px;">' +
        '<div class="tv-game-card-title" style="font-size:16px;">' + escapeHtml(item.title) + '</div>' +
        '<div class="tv-game-card-desc" style="font-size:12px;margin-top:4px;">' + escapeHtml(item.sub) + '</div>' +
        '</div>';
      card.onclick = function () {
        lastHubFocusedEl = card;
        if (typeof window.openTvGame === 'function') {
          window.openTvGame(item.id);
        } else if (typeof window.loadTvGamesBundle === 'function') {
          if (typeof showToast === 'function') showToast('Cargando juego...');
          window.loadTvGamesBundle(function () {
            if (typeof window.openTvGame === 'function') window.openTvGame(item.id);
          });
        }
      };
      kidsGamesRow.appendChild(card);
    })(topKids5[kg]);
  }
  container.appendChild(kidsGamesSec);

  if (catalogData.kidsSeries && catalogData.kidsSeries.length > 0) {
    appendSection(container, 'Series de Dibujos en Español', 'Bluey, Patrulla Canina, Peppa Pig, Bob Esponja, Doraemon y más', catalogData.kidsSeries, 'media', true);
  }
  if (catalogData.kidsMovies && catalogData.kidsMovies.length > 0) {
    appendSection(container, 'Películas Infantiles y Familiares en Español', 'Todo el cine infantil y animación en castellano', catalogData.kidsMovies, 'media', true);
  }
}

function renderProgressiveIfSafe(immediate) {
  if (!catalogData.loaded) return;
  if (activeScreen !== 'hub') return;
  var runRender = function () {
    tvProgressiveRenderTimer = null;
    if (!catalogData.loaded || activeScreen !== 'hub') return;
    var activeEl = document.activeElement;
    if (activeEl && activeEl.tagName === 'INPUT') return;
    if (activeEl && hubDynamicContent && hubDynamicContent.contains(activeEl)) {
      return;
    }
    renderHubContent();
  };
  if (immediate) {
    if (tvProgressiveRenderTimer) {
      clearTimeout(tvProgressiveRenderTimer);
      tvProgressiveRenderTimer = null;
    }
    runRender();
    return;
  }
  if (tvProgressiveRenderTimer) clearTimeout(tvProgressiveRenderTimer);
  tvProgressiveRenderTimer = setTimeout(runRender, 160);
}

function updateTdtEpgCardsInPlace() {
  if (!hubDynamicContent || !catalogData.epg) return;
  var cards = hubDynamicContent.querySelectorAll('.tv-card[data-tdt-id]');
  for (var i = 0; i < cards.length; i++) {
    var card = cards[i];
    var id = card.getAttribute('data-tdt-id');
    var chEpg = id ? catalogData.epg[id] : null;
    if (!chEpg) continue;
    var nowEl = card.querySelector('.tv-channel-epg-now');
    if (nowEl && chEpg.now && chEpg.now.title) {
      nowEl.textContent = chEpg.now.title;
    }
    var fillEl = card.querySelector('.tv-channel-epg-fill');
    if (fillEl && typeof chEpg.progressPct === 'number') {
      fillEl.style.width = Math.max(6, Math.min(100, chEpg.progressPct)) + '%';
    }
  }
}

function prewarmFlagshipChannels() {
  // Disabled auto-extraction of Antena 3 / flagship third-party channels at TV startup
  // so TV boots quietly and only tunes live streams when explicitly selected by the user.
  return;
}

function loadLiveEpg() {
  xhrJson('GET', '/api/epg/live', null, function (_e, d) {
    if (d && d.epg) {
      catalogData.epg = d.epg;
      if (catalogData.loaded && (activeHubTab === 'tdt' || activeHubTab === 'home')) {
        updateTdtEpgCardsInPlace();
      }
    }
  });
}

// Instant cold-boot snapshot hydration (0ms render on repeat visits)
try {
  var snapRaw = localStorage.getItem(TV_TDT_SNAP_KEY);
  if (snapRaw) {
    var snap = JSON.parse(snapRaw);
    if (snap && Array.isArray(snap.channels) && snap.channels.length > 0) {
      catalogData.tdtBase = snap.channels;
      mergeTvLiveCatalog();
      catalogData.loaded = true;
    }
  }
} catch (e) {}

var tvCatalogRetryCount = 0;
function loadTvCatalog() {
  var pending = 8;
  var anySuccess = false;
  function onPartialReady() {
    var hasAny =
      catalogData.tdt.length > 0 ||
      catalogData.cinemaReleases.length > 0 ||
      catalogData.movies.length > 0 ||
      catalogData.series.length > 0 ||
      catalogData.kidsMovies.length > 0;
    if (hasAny && !catalogData.loaded) {
      catalogData.loaded = true;
      renderHubContent();
    } else if (hasAny) {
      renderProgressiveIfSafe();
    }
  }
  function checkDone() {
    pending--;
    onPartialReady();
    if (pending <= 0) {
      mergeTvLiveCatalog();
      var hasAnyItems =
        catalogData.cinemaReleases.length > 0 ||
        catalogData.movies.length > 0 ||
        catalogData.series.length > 0 ||
        catalogData.tdt.length > 0;
      if (anySuccess || hasAnyItems) {
        catalogData.loaded = true;
        renderProgressiveIfSafe(true);
      } else if (tvCatalogRetryCount < 3) {
        tvCatalogRetryCount += 1;
        setTimeout(loadTvCatalog, 2500);
      } else {
        catalogData.loaded = true;
        renderHubContent();
      }
    }
  }

  var tdtPlatform = (typeof isTizenDevice !== 'undefined' && isTizenDevice)
    ? 'tizen'
    : ((typeof isGoogleTvDevice !== 'undefined' && isGoogleTvDevice)
      ? 'googletv'
      : ((typeof isWebOsDevice !== 'undefined' && isWebOsDevice) ? 'webos' : 'tv'));
  xhrJson('GET', '/api/catalog/tdt?device=tv&platform=' + encodeURIComponent(tdtPlatform), null, function (err, d) {
    if (!err && d && Array.isArray(d.channels)) {
      anySuccess = true;
      catalogData.tdtBase = d.channels;
      try {
        localStorage.setItem(TV_TDT_SNAP_KEY, JSON.stringify({ ts: Date.now(), channels: d.channels.slice(0, 60) }));
      } catch (e) {}
    }
    mergeTvLiveCatalog();
    checkDone();
  });
  xhrJson('GET', '/api/catalog/latest-releases?lang=' + encodeURIComponent(activeTvLang), null, function (err, d) {
    if (!err && d) {
      anySuccess = true;
      if (Array.isArray(d.cinemaReleases)) catalogData.cinemaReleases = d.cinemaReleases;
      if (Array.isArray(d.newSeasons)) catalogData.newSeasons = d.newSeasons;
    }
    checkDone();
  });
  xhrJson('GET', '/api/catalog/movies?category=trending&page=1&lang=' + encodeURIComponent(activeTvLang), null, function (err, d) {
    if (!err && d && Array.isArray(d.movies)) {
      anySuccess = true;
      catalogData.movies = d.movies;
    }
    checkDone();
  });
  xhrJson('GET', '/api/catalog/series?category=trending&page=1&lang=' + encodeURIComponent(activeTvLang), null, function (err, d) {
    if (!err && d && Array.isArray(d.series)) {
      anySuccess = true;
      catalogData.series = d.series;
    }
    checkDone();
  });
  xhrJson('GET', '/api/catalog/series?provider=anime_all&category=trending&page=1&lang=' + encodeURIComponent(activeTvLang), null, function (err, d) {
    if (!err && d && Array.isArray(d.series)) {
      anySuccess = true;
      catalogData.anime = d.series;
    }
    checkDone();
  });
  xhrJson('GET', '/api/catalog/world-tv', null, function (err, d) {
    if (!err && d && Array.isArray(d.channels)) {
      anySuccess = true;
      catalogData.worldTv = d.channels;
    }
    mergeTvLiveCatalog();
    checkDone();
  });
  xhrJson('GET', '/api/catalog/movies?category=kids&page=1&lang=es', null, function (err, d) {
    if (!err && d && Array.isArray(d.movies)) {
      anySuccess = true;
      for (var km = 0; km < d.movies.length; km++) {
        if (d.movies[km]) d.movies[km]._forceEs = true;
      }
      catalogData.kidsMovies = d.movies;
    }
    checkDone();
  });
  xhrJson('GET', '/api/catalog/series?category=kids&page=1&lang=es', null, function (err, d) {
    if (!err && d && Array.isArray(d.series)) {
      anySuccess = true;
      for (var ks = 0; ks < d.series.length; ks++) {
        if (d.series[ks]) d.series[ks]._forceEs = true;
      }
      catalogData.kidsSeries = d.series;
    }
    checkDone();
  });
  loadLiveEpg();
}
setInterval(loadLiveEpg, 3 * 60 * 1000);
if (window.addEventListener) {
  window.addEventListener('online', function () {
    if (typeof runTvVersionCheck === 'function') runTvVersionCheck(false);
    if (!catalogData.loaded || (catalogData.movies.length === 0 && catalogData.tdt.length === 0)) {
      tvCatalogRetryCount = 0;
      loadTvCatalog();
    }
    if (typeof requestPairingCode === 'function' && !isPaired) {
      requestPairingCode(false);
    }
  });
}

// ===================================================================
// SMART TV AUTO-GOAL DVR WATCHER & 10-FOOT REPLAY BANNER
// ===================================================================
var lastSeenTvGoalId = null;
function checkTvAutoGoals() {
  xhrJson('GET', '/api/clips/auto-goals', null, function (err, res) {
    if (err || !res || !Array.isArray(res.clips) || res.clips.length === 0) return;
    var latest = res.clips[0];
    if (!latest || !latest.id || latest.id === lastSeenTvGoalId) return;
    if (!lastSeenTvGoalId) {
      lastSeenTvGoalId = latest.id;
      return;
    }
    lastSeenTvGoalId = latest.id;
    showTvGoalToast(latest);
  });
}

function showTvGoalToast(clip) {
  var existing = document.getElementById('tv-goal-toast');
  if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

  var toast = document.createElement('div');
  toast.id = 'tv-goal-toast';
  toast.style.position = 'fixed';
  toast.style.top = '36px';
  toast.style.right = '40px';
  toast.style.zIndex = '9999';
  toast.style.background = 'rgba(10, 10, 16, 0.96)';
  toast.style.border = '2px solid #10b981';
  toast.style.borderRadius = '20px';
  toast.style.padding = '18px 26px';
  toast.style.boxShadow = '0 12px 36px rgba(16, 185, 129, 0.35)';
  toast.style.color = '#ffffff';
  toast.style.fontFamily = 'system-ui, -apple-system, sans-serif';
  toast.style.display = 'flex';
  toast.style.alignItems = 'center';
  toast.style.gap = '16px';
  toast.style.maxWidth = '560px';

  toast.innerHTML =
    '<div style="width:44px;height:44px;border-radius:12px;background:#10b981;display:flex;align-items:center;justify-content:center;font-size:24px;flex-shrink:0;">⚽</div>' +
    '<div style="min-width:0;flex:1;">' +
    '<div style="font-size:16px;font-weight:900;color:#34d399;text-transform:uppercase;letter-spacing:0.5px;">¡GOL! ' +
    escapeHtml(clip.goalScorer || clip.team) + ' (' + escapeHtml(clip.matchMinute) + '\')</div>' +
    '<div style="font-size:13px;color:#d1d5db;margin-top:2px;">' + escapeHtml(clip.matchTeams) + ' · ' + escapeHtml(clip.scoreLine) + '</div>' +
    '</div>' +
    '<button id="tv-goal-toast-btn" style="padding:10px 18px;border-radius:12px;background:#10b981;border:none;color:#000;font-weight:900;font-size:13px;cursor:pointer;">Ver Gol</button>';

  document.body.appendChild(toast);

  var btn = document.getElementById('tv-goal-toast-btn');
  if (btn) {
    btn.onclick = function () {
      if (typeof playMediaUrl === 'function') {
        playMediaUrl(
          clip.clipUrl,
          '⚽ ¡GOL! ' + (clip.goalScorer || clip.team) + ' (' + clip.matchMinute + '\')',
          clip.matchTeams
        );
      }
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    };
  }

  setTimeout(function () {
    if (toast.parentNode) toast.parentNode.removeChild(toast);
  }, 10000);
}

// [16] Removed 15s /api/clips/auto-goals HTTP polling loop to eliminate continuous Smart TV background traffic.
