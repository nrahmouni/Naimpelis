// ===================================================================
// TV v2 10-FOOT BROADCAST HUB, RESUME CHANNEL, LIVE TDT/DAZN & SEARCH (ES5)
// ===================================================================
var TV_TDT_SNAP_KEY = 'naim_tv_tdt_snap_v2';
var tvLiveFilterDebounce = null;
var tvSearchDebounce = null;
var tvProgressiveRenderTimer = null;
var tvEpgLastUpdate = 0;
var tvEpgFailed = false;
var tvEpgLoading = false;
function tvEpgCopy(es, ca, en) {
  var lang = String(document.documentElement.lang || 'es').toLowerCase();
  return lang.indexOf('ca') === 0 ? ca : lang.indexOf('es') === 0 ? es : en;
}
function tvEpgStatusText() {
  if (tvEpgFailed) return tvEpgLastUpdate ? tvEpgCopy('Guía desactualizada', 'Guia desactualitzada', 'Guide out of date') : tvEpgCopy('Guía no disponible', 'Guia no disponible', 'Guide unavailable');
  if (tvEpgLoading) return tvEpgCopy('Actualizando guía…', 'Actualitzant guia…', 'Updating guide…');
  return tvEpgLastUpdate ? tvEpgCopy('Actualizada: ', 'Actualitzada: ', 'Updated: ') + new Date(tvEpgLastUpdate).toLocaleTimeString() : tvEpgCopy('Esperando programación', 'Esperant programació', 'Waiting for schedule');
}
function tvEpgUnknown() { return tvEpgCopy('Sin programación confirmada', 'Sense programació confirmada', 'No confirmed schedule'); }

var SVG_ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
var SVG_ICON_TV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="14" rx="2"/><polyline points="8 2 12 6 16 2"/></svg>';
var SVG_ICON_SPORTS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="12 7 16 10 14.5 15 9.5 15 8 10 12 7"/></svg>';
var SVG_ICON_SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>';
var SVG_ICON_PHONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="2"/><line x1="11" y1="18" x2="13" y2="18"/></svg>';

function escapeHtml(str) {
  var s = String(str || '');
  if (!/[&<>"]/.test(s)) return s;
  return s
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

function getTvChannelCrestSvg(ch) {
  var id = String((ch && ch.id) || '').toLowerCase();
  var name = String((ch && ch.name) || 'TV');
  var nameLower = name.toLowerCase();
  var cat = String((ch && ch.category) || '').toLowerCase();
  var mark = escapeHtml(String((ch && ch.shortMark) || name).slice(0, 6));

  if (id === 'tdt-la1' || nameLower === 'la 1' || nameLower.indexOf('la 1 ') === 0) {
    return '<svg class="tv-channel-crest-svg" viewBox="0 0 96 64" aria-hidden="true">' +
      '<rect x="14" y="6" width="68" height="52" rx="16" fill="#0A66D6" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>' +
      '<text x="48" y="44" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="34" font-weight="900">1</text>' +
      '</svg>';
  }
  if (id === 'tdt-la2' || nameLower === 'la 2' || nameLower.indexOf('la 2 ') === 0) {
    return '<svg class="tv-channel-crest-svg" viewBox="0 0 96 64" aria-hidden="true">' +
      '<rect x="14" y="6" width="68" height="52" rx="16" fill="#009BB0" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>' +
      '<text x="48" y="44" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="34" font-weight="900">2</text>' +
      '</svg>';
  }
  if (id === 'tdt-antena3' || nameLower.indexOf('antena 3') !== -1) {
    return '<svg class="tv-channel-crest-svg" viewBox="0 0 96 64" aria-hidden="true">' +
      '<polygon points="48,6 76,54 20,54" fill="#F97316" stroke="rgba(255,255,255,0.4)" stroke-width="2"/>' +
      '<polygon points="48,18 65,48 31,48" fill="#FDE047" opacity="0.28"/>' +
      '<text x="48" y="46" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="22" font-weight="900">A3</text>' +
      '</svg>';
  }
  if (id === 'tdt-cuatro' || nameLower.indexOf('cuatro') !== -1) {
    return '<svg class="tv-channel-crest-svg" viewBox="0 0 96 64" aria-hidden="true">' +
      '<circle cx="48" cy="32" r="25" fill="#E11D48" stroke="rgba(255,255,255,0.45)" stroke-width="2.5"/>' +
      '<text x="48" y="43" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="31" font-weight="900">4</text>' +
      '</svg>';
  }
  if (id === 'tdt-telecinco' || nameLower.indexOf('telecinco') !== -1) {
    return '<svg class="tv-channel-crest-svg" viewBox="0 0 96 64" aria-hidden="true">' +
      '<circle cx="48" cy="32" r="25" fill="#0284C7" stroke="rgba(255,255,255,0.45)" stroke-width="2.5"/>' +
      '<text x="48" y="43" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="31" font-weight="900">5</text>' +
      '</svg>';
  }
  if (id === 'tdt-lasexta' || nameLower.indexOf('lasexta') !== -1 || nameLower.indexOf('la sexta') !== -1) {
    return '<svg class="tv-channel-crest-svg" viewBox="0 0 96 64" aria-hidden="true">' +
      '<polygon points="28,8 68,8 82,32 68,56 28,56 14,32" fill="#10B981" stroke="rgba(255,255,255,0.4)" stroke-width="2"/>' +
      '<text x="48" y="42" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="28" font-weight="900">6</text>' +
      '</svg>';
  }
  if (id === 'tdt-24h' || nameLower.indexOf('24h') !== -1) {
    return '<svg class="tv-channel-crest-svg" viewBox="0 0 96 64" aria-hidden="true">' +
      '<rect x="10" y="10" width="76" height="44" rx="12" fill="#DC2626" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>' +
      '<text x="48" y="40" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="24" font-weight="900">24h</text>' +
      '</svg>';
  }
  if (id === 'tdt-teledeporte' || nameLower.indexOf('teledeporte') !== -1) {
    return '<svg class="tv-channel-crest-svg" viewBox="0 0 96 64" aria-hidden="true">' +
      '<rect x="10" y="10" width="76" height="44" rx="12" fill="#F97316" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>' +
      '<text x="48" y="40" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="24" font-weight="900">tdp</text>' +
      '</svg>';
  }
  if (cat === 'dazn' || id.indexOf('dazn') !== -1 || nameLower.indexOf('dazn') !== -1) {
    return '<svg class="tv-channel-crest-svg" viewBox="0 0 96 64" aria-hidden="true">' +
      '<rect x="12" y="8" width="72" height="48" rx="10" fill="#18181B" stroke="#EAB308" stroke-width="2.5"/>' +
      '<text x="48" y="39" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="21" font-weight="900" letter-spacing="1">DAZN</text>' +
      '</svg>';
  }
  if (cat === 'movistar' || id.indexOf('mplus') !== -1 || nameLower.indexOf('movistar') !== -1 || nameLower.indexOf('m+') !== -1) {
    return '<svg class="tv-channel-crest-svg" viewBox="0 0 96 64" aria-hidden="true">' +
      '<rect x="12" y="8" width="72" height="48" rx="12" fill="#0B3B69" stroke="#38BDF8" stroke-width="2.2"/>' +
      '<text x="48" y="41" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="26" font-weight="900">M+</text>' +
      '</svg>';
  }
  return '<div class="tv-channel-mark">' + mark + '</div>';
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

var TV_FLAGSHIP_CHANNEL_IDS = {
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

function getChannelPriorityRank(ch) {
  var id = String(ch.id || '').toLowerCase();
  var flagship = TV_FLAGSHIP_CHANNEL_IDS[id];
  if (flagship) return flagship;
  var cat = String(ch.category || '').toLowerCase();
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

// Same four catalogue buckets as the mobile client. Keep server-provided tracks intact.
function mergeTvLiveCatalog() {
  var sources = [catalogData.tdtBase, catalogData.rbtvChannels, catalogData.belixChannels, catalogData.worldTv];
  var decorated = [];
  var seen = Object.create(null);
  for (var b = 0; b < sources.length; b++) {
    var list = Array.isArray(sources[b]) ? sources[b] : [];
    for (var i = 0; i < list.length; i++) {
      var channel = list[i];
      if (!channel || !channel.id || seen[channel.id]) continue;
      seen[channel.id] = true;
      decorated.push({ ch: channel, rank: getChannelPriorityRank(channel) });
    }
  }
  decorated.sort(function (a, b) { return a.rank - b.rank; });
  catalogData.tdt = decorated.map(function (entry) { return entry.ch; });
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
  if (filterKey === 'intl_all') {
    return !(cat === 'generalistas' || cat === 'noticias_deportes' || cat === 'entretenimiento' || cat === 'dazn' || cat === 'movistar' || cat === 'cine_series' || cat === 'documentales' || cat === 'infantil_autonomicas');
  }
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
  btn.setAttribute('aria-label', String(kind === 'tdt' ? item.name || 'TV' : item.title || tvT('movieLabel')));
  btn.setAttribute('data-tv-focus-key', kind + ':' + String(item.id || item.tmdbId || item.title || item.name || ''));

  if (kind === 'tdt') {
    btn.setAttribute('data-tdt-id', item.id);
    var dialText = item.dial ? String(item.dial) : '';
    var grad = getChannelBrandGradient(item);
    var chEpg = catalogData.epg ? catalogData.epg[item.id] : null;
    var nowTitle = chEpg && chEpg.now && chEpg.now.title ? chEpg.now.title : tvEpgUnknown();
    var pct = chEpg && typeof chEpg.progressPct === 'number' && isFinite(chEpg.progressPct) ? Math.max(0, Math.min(100, chEpg.progressPct)) : null;
    var crestHtml = '<div class="tv-channel-crest-layer">' + getTvChannelCrestSvg(item) + '</div>';
    var logoHtml = item.logoUrl
      ? crestHtml + '<img class="tv-channel-logo-img" src="' + escapeHtml(item.logoUrl) + '" alt="' + escapeHtml(item.name || 'TV') + '" loading="lazy" referrerpolicy="no-referrer" />'
      : crestHtml;

    btn.innerHTML =
      '<div class="tv-channel-stage" style="background:' + grad + ';">' +
      '<div class="tv-channel-stage-top">' +
      (dialText ? '<span class="tv-channel-dial" aria-label="' + escapeHtml(tvT('dialPrefix') + dialText) + '">' + escapeHtml(dialText) + '</span>' : '<span></span>') +
      '<span class="tv-channel-live"><span class="tv-live-dot"></span>' + escapeHtml(tvEpgCopy('Directo', 'Directe', 'Live')) + '</span>' +
      '</div>' +
      '<div class="tv-channel-logo-stage">' + logoHtml + '</div>' +
      '</div>' +
      '<div class="tv-card-body">' +
      '<div class="tv-card-title">' + escapeHtml(item.name) + '</div>' +
      '<div class="tv-channel-epg-now">' + escapeHtml(nowTitle) + '</div>' +
      '<div class="tv-channel-epg-bar"' + (pct === null ? ' style="display:none"' : '') + '><div class="tv-channel-epg-fill" style="width:' + (pct === null ? 0 : pct) + '%;"></div></div>' +
      '</div>';

    if (item.logoUrl) {
      var logoImgEl = btn.querySelector('.tv-channel-logo-img');
      var crestLayerEl = btn.querySelector('.tv-channel-crest-layer');
      if (logoImgEl) {
        var revealLogo = function () {
          if (logoImgEl.naturalWidth > 0 && logoImgEl.naturalHeight > 0) {
            logoImgEl.className = 'tv-channel-logo-img is-loaded';
            if (crestLayerEl) crestLayerEl.style.opacity = '0';
          } else {
            logoImgEl.style.display = 'none';
          }
        };
        logoImgEl.onload = revealLogo;
        logoImgEl.onerror = function () {
          logoImgEl.style.display = 'none';
          if (crestLayerEl) crestLayerEl.style.opacity = '1';
        };
        if (logoImgEl.complete) {
          revealLogo();
        }
      }
    }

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
      if (item._tvResume && typeof tvResumeHistoryItem === 'function') tvResumeHistoryItem(item);
      else if (isTv) openSeriesModalOnTv(item);
      else if (typeof openTvMovieDetails === 'function') openTvMovieDetails(item);
      else { unlockAudio(); playMovieOnTv(item); }
    };
  }
  return btn;
}

var tvShelfPages = Object.create(null);
function tvShelfPageSize(kind, full, width, height) {
  var h = Math.max(360, Number(height) || 720);
  var target = kind === 'tdt' ? Math.max(115, Math.min(290, h * 0.235)) : Math.max(76, Math.min(190, h * 0.155));
  var columns = Math.max(1, Math.min(kind === 'tdt' ? 7 : 9, Math.floor(Math.max(0, Number(width) || 0) / (target + 8))));
  return columns * (full ? 2 : 1);
}
function appendSection(parent, title, subtitle, items, kind, useGrid, maxOverride) {
  if (!items || !items.length) return;
  var sec = document.createElement('section');
  sec.className = 'tv-section tv-paged-section';
  sec.setAttribute('aria-label', title);
  var head = document.createElement('div');
  head.className = 'tv-section-head';
  var heading = document.createElement('h2'); heading.className = 'tv-section-title'; heading.textContent = title;
  head.appendChild(heading);
  if (subtitle) { var sub = document.createElement('div'); sub.className = 'tv-section-sub'; sub.textContent = subtitle; head.appendChild(sub); }
  var list = document.createElement('div'); list.className = 'tv-grid tv-paged-grid' + (kind === 'tdt' ? ' tv-paged-channels' : '');
  var controls = document.createElement('div'); controls.className = 'tv-shelf-pager';
  var prev = document.createElement('button'); prev.type = 'button'; prev.className = 'tv-btn';
  prev.textContent = tvEpgCopy('Anterior', 'Anterior', 'Previous');
  var next = document.createElement('button'); next.type = 'button'; next.className = 'tv-btn';
  next.textContent = tvEpgCopy('Siguiente', 'Següent', 'Next');
  var count = document.createElement('span'); count.setAttribute('aria-live','polite');
  controls.appendChild(prev); controls.appendChild(count); controls.appendChild(next);
  sec.appendChild(head); sec.appendChild(list); sec.appendChild(controls); parent.appendChild(sec);
  var key = activeHubTab + ':' + title + ':' + (activeHubTab === 'tdt' ? activeLiveFilter + ':' + activeLiveSearch : activeHubTab === 'search' ? catalogData.searchQuery : '');
  var total = typeof maxOverride === 'number' && maxOverride > 0 ? Math.min(items.length,maxOverride) : items.length;
  var width = list.clientWidth || sec.clientWidth || hubDynamicContent.clientWidth || 900;
  var size = tvShelfPageSize(kind,useGrid,width,window.innerHeight);
  var columns = size / (useGrid ? 2 : 1);
  var cardWidth = Math.max(1, Math.floor((width - 8 * (columns - 1) - 2) / columns));
  list.setAttribute('data-tv-columns', String(columns));
  list.style.gridTemplateColumns = 'repeat(' + columns + ', minmax(0, 1fr))';
  var pages = Math.max(1,Math.ceil(total/size));
  var page = Math.max(0,Math.min(pages-1,tvShelfPages[key] || 0));
  prev.setAttribute('aria-label', tvEpgCopy('Página anterior de ', 'Pàgina anterior de ', 'Previous page of ') + title);
  next.setAttribute('aria-label', tvEpgCopy('Página siguiente de ', 'Pàgina següent de ', 'Next page of ') + title);
  function paint(focus) {
    tvShelfPages[key] = page;
    list.innerHTML = '';
    var fragment = document.createDocumentFragment();
    for(var i=page*size;i<Math.min(total,(page+1)*size);i++) {
      var card = buildCardButton(items[i],kind);
      card.style.width = cardWidth+'px';
      card.style.maxWidth = cardWidth+'px';
      card.style.minWidth = '0';
      card.style.flex = '0 0 '+cardWidth+'px';
      card.style.webkitFlex = '0 0 '+cardWidth+'px';
      if (!(window.CSS && CSS.supports && CSS.supports('display','grid'))) card.style.setProperty('margin-right', ((i-page*size+1)%columns===0?'0':'8px'), 'important');
      fragment.appendChild(card);
    }
    list.appendChild(fragment);
    prev.disabled = page === 0; next.disabled = page >= pages-1;
    count.textContent = String(page+1)+' / '+String(pages);
    controls.style.display = pages > 1 ? 'flex' : 'none';
    if(typeof invalidateTvFocusCache === 'function') invalidateTvFocusCache();
    if(focus && list.firstElementChild) list.firstElementChild.focus();
  }
  prev.onclick = function(){if(page>0){page--;paint(true);}};
  next.onclick = function(){if(page<pages-1){page++;paint(true);}};
  list.setAttribute('data-tv-paged-shelf', 'true');
  list.tvMovePage = function(delta) { if (page + delta < 0 || page + delta >= pages) return false; page += delta; paint(true); return true; };
  paint(false);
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
    music: 'tabMusic',
    library: 'tabLibrary',
    aircast: 'tabAirCast'
  };
  if (tvStageTitleEl && map[tabKey]) {
    tvStageTitleEl.textContent = tvT(map[tabKey]);
  }
  if (document.body) {
    document.body.setAttribute('data-tv-tab', String(tabKey || 'home'));
  }
}

function selectHubTabProgrammatic(tabKey, filterKey) {
  if (activeHubTab === 'music' && tabKey !== 'music' && typeof stopTvMusic === 'function') stopTvMusic();
  if (tabKey && tabKey !== 'search') {
    window.__riffanLastHubTab = tabKey;
  }
  var tabBtns = document.querySelectorAll('#hub-nav-tabs .hub-tab-btn');
  for (var k = 0; k < tabBtns.length; k++) {
    var dk = tabBtns[k].getAttribute('data-tab');
    var cls = 'hub-tab-btn rail-item' + (tabBtns[k].hidden ? ' tv-legacy-nav' : '');
    var selectedTab = dk === tabKey || (dk === 'movies' && (tabKey === 'releases' || tabKey === 'anime'));
    if (selectedTab) cls += ' active';
    tabBtns[k].className = cls;
    if (selectedTab) tabBtns[k].setAttribute('aria-current', 'page');
    else tabBtns[k].removeAttribute('aria-current');
  }
  var searchBtn = document.getElementById('btn-stage-search');
  if (searchBtn) {
    searchBtn.className = 'rail-item rail-util-btn rail-search-isolated' + (tabKey === 'search' ? ' active' : '');
    if (tabKey === 'search') searchBtn.setAttribute('aria-current', 'page');
    else searchBtn.removeAttribute('aria-current');
  }
  activeHubTab = tabKey;
  if (tabKey === 'tdt') {
    activeLiveSearch = '';
  }
  if (filterKey) {
    activeLiveFilter = filterKey;
    activeLiveVisibleLimit = 36;
  }
  if (hubScrollBody) hubScrollBody.scrollTop = 0;
  renderHubContent();
  if (tabKey !== 'search') {
    var selected = document.querySelector('#hub-nav-tabs .hub-tab-btn.active');
    if (selected && selected.focus) selected.focus();
  }
}

function findDial54Channel() {
  var list = catalogData.tdt || [];
  for (var i = 0; i < list.length; i++) {
    var ch = list[i];
    if (!ch) continue;
    if (Number(ch.dial) === 54) return ch;
  }
  return null;
}

function buildQuickActionDock() {
  var section = document.createElement('section');
  section.className = 'tv-home-destinations';
  var heading = document.createElement('h2');
  heading.className = 'tv-section-title';
  heading.textContent = tvEpgCopy('Accesos directos', 'Accessos directes', 'Quick access');
  section.appendChild(heading);
  var dock = document.createElement('div');
  dock.className = 'tv-quick-dock tv-home-dock';
  var resumeCh = typeof getLastWatchedChannelObj === 'function' ? getLastWatchedChannelObj() : null;
  function addAction(id, icon, title, action, primary) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'tv-quick-btn tv-destination' + (primary ? ' resume-channel' : '');
    button.id = id;
    button.tabIndex = 0;
    button.innerHTML = icon + '<span>' + escapeHtml(title) + '</span>';
    button.onclick = action;
    dock.appendChild(button);
    return button;
  }
  function tune(ch, button) {
    lastHubFocusedEl = button;
    unlockAudio();
    playTdtChannelOnTv(ch, 0);
  }
  if (resumeCh) {
    addAction('btn-quick-resume', SVG_ICON_PLAY, tvT('quickResumePre') + resumeCh.name, function () { tune(resumeCh, this); }, false);
  } else {
    addAction('btn-quick-tdt', SVG_ICON_TV, tvT('quickTdtBtn'), function () { selectHubTabProgrammatic('tdt', 'es_tdt'); }, false);
  }
  addAction('btn-quick-futbol', SVG_ICON_SPORTS, tvEpgCopy('Deportes en directo', 'Esports en directe', 'Live sports'), function () { selectHubTabProgrammatic('futbol'); }, false);
  addAction('btn-quick-guide', SVG_ICON_TV, tvEpgCopy('Guía EPG en directo', 'Guia EPG en directe', 'Live EPG guide'), function () { window.__riffanTvLiveViewMode = 'epg'; selectHubTabProgrammatic('tdt'); }, false);
  addAction('btn-quick-pair', SVG_ICON_PHONE, tvT('quickPairBtn'), function () { switchTvScreen('pairing'); }, false);
  section.appendChild(dock);
  return section;
}

function buildHeroCard(featured, showLiveShortcut) {
  if (!featured) return null;
  var hero = document.createElement('div');
  hero.className = 'tv-hero tv-lounge-hero';
  var bgSrc = featured.backdrop || featured.poster || '';
  var isTv = featured.mediaType === 'tv';
  var metaStr = (isTv ? tvT('heroSeriesMeta') : tvT('heroMovieMeta')) +
    (featured.year ? ' · ' + featured.year : '') +
    (featured.rating ? ' · ★ ' + featured.rating : '');
  hero.innerHTML =
    (bgSrc ? '<img class="tv-hero-bg' + (featured.backdrop ? '' : ' tv-hero-poster-fallback-art') + '" src="' + escapeHtml(bgSrc) + '" alt="" />' : '') +
    '<div class="tv-hero-grad"></div>' +
    '<div class="tv-hero-content">' +
    '<div class="tv-lounge-kicker">' + escapeHtml(tvEpgCopy('DESTACADO', 'DESTACAT', 'FEATURED')) + '</div>' +
    '<div class="tv-hero-meta">' + escapeHtml(metaStr) + '</div>' +
    '<h1 class="tv-hero-title">' + escapeHtml(featured.title) + '</h1>' +
    '<p class="tv-hero-desc">' + escapeHtml(featured.overview || tvT('heroDescFallback')) + '</p>' +
    '<div class="tv-hero-btns">' +
    '<button type="button" class="tv-btn-primary" id="btn-hero-play" tabindex="0">' + SVG_ICON_PLAY + '<span>' + escapeHtml(isTv ? tvT('heroWatchSeasons') : tvT('heroPlayNow')) + '</span></button>' +
    (showLiveShortcut ? '<button type="button" class="tv-btn" id="btn-hero-live" tabindex="0">' + escapeHtml(tvT('heroLiveAction')) + '</button>' : '') +
    (!isTv ? '<button type="button" class="tv-btn" id="btn-hero-details" tabindex="0">' + escapeHtml(tvEpgCopy('Más información', 'Més informació', 'More info')) + '</button>' : '') +
    '</div></div>';
  var heroImage = hero.querySelector('.tv-hero-bg');
  if (heroImage) heroImage.onerror = function () { heroImage.style.display = 'none'; };

  setTimeout(function () {
    if (!document.body.contains(hero)) return;
    var pBtn = hero.querySelector('#btn-hero-play');
    var lBtn = hero.querySelector('#btn-hero-live');
    var sBtn = hero.querySelector('#btn-hero-details');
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
        if (typeof openTvMovieDetails === 'function') openTvMovieDetails(featured);
        else { unlockAudio(); playMovieOnTv(featured); }
      };
    }
  }, 0);
  return hero;
}

function renderLiveChannelGridInto(containerEl) {
  if (!containerEl) return;
  containerEl.innerHTML = '';
  var channels = filterTdtChannels(activeLiveFilter);
  if (channels.length) appendSection(containerEl, tvT('liveGridTitle'), channels.length + tvT('liveGridSubSuffix'), channels, 'tdt', true);
  else {
    var empty = document.createElement('div'); empty.className = 'tv-empty-state';
    empty.textContent = tvEpgCopy('No hay canales para este filtro.', 'No hi ha canals per a aquest filtre.', 'No channels for this filter.');
    containerEl.appendChild(empty);
  }
  if (typeof invalidateTvFocusCache === 'function') invalidateTvFocusCache();
}

var tvTimelineOffset = 0;
var tvTimelineHalfHour = 1800000;
function tvTimelineStart() { return Math.floor(Date.now() / tvTimelineHalfHour) * tvTimelineHalfHour + tvTimelineOffset * tvTimelineHalfHour; }
function tvTimelineTime(ms) { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
function tvTimelineBlocks(epg, start, end, now) {
  var all = epg ? [epg.now, epg.next].concat(epg.upcoming || []) : [];
  var programs = all.filter(function(p) { return p && typeof p.title === 'string' && p.title.trim() && typeof p.startMs === 'number' && typeof p.stopMs === 'number' && isFinite(p.startMs) && isFinite(p.stopMs) && p.stopMs > p.startMs; });
  programs.sort(function(a,b) { return a.startMs - b.startMs || a.stopMs - b.stopMs; });
  var out = [], last = start, seen = {};
  for (var i = 0; i < programs.length; i++) {
    var p = programs[i], key = p.startMs + ':' + p.stopMs + ':' + p.title;
    if (seen[key]) continue;
    seen[key] = true;
    var left = Math.max(start, last, p.startMs), right = Math.min(end, p.stopMs);
    if (right <= left) continue;
    out.push({ p:p, left:(left-start)/(end-start)*100, width:(right-left)/(end-start)*100, live:now >= p.startMs && now < p.stopMs });
    last = right;
  }
  return out;
}
function tvTimelineTrackHtml(epg, start, now) {
  var end = start + 6 * tvTimelineHalfHour;
  var blocks = tvTimelineBlocks(epg, start, end, now);
  var html = '';
  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i];
    html += '<span class="tv-timeline-program' + (b.live ? ' is-live' : '') + '" style="left:' + b.left + '%;width:' + b.width + '%;"><strong>' + escapeHtml(b.p.title) + '</strong><small>' + tvTimelineTime(b.p.startMs) + ' – ' + tvTimelineTime(b.p.stopMs) + '</small></span>';
  }
  if (!blocks.length) html += '<span class="tv-timeline-empty">' + escapeHtml(tvEpgUnknown()) + '</span>';
  if (now >= start && now < end) html += '<span class="tv-timeline-now" style="left:' + ((now-start)/(end-start)*100) + '%;" aria-hidden="true"></span>';
  return html;
}
function renderLiveEpgGuideInto(containerEl) {
  if (!containerEl) return;
  containerEl.innerHTML = '';
  var filteredList = filterTdtChannels(activeLiveFilter);
  var limitToUse = activeLiveSearch ? filteredList.length : Math.min(activeLiveVisibleLimit, filteredList.length);

  var sec = document.createElement('div');
  sec.className = 'tv-section';
  var head = document.createElement('div');
  head.className = 'tv-section-head';
  head.innerHTML =
    '<div class="tv-section-title">' + escapeHtml(tvEpgCopy('Guía de emisión en directo (EPG)', 'Guia en directe (EPG)', 'Live programme guide (EPG)')) + '</div>' +
    '<div class="tv-section-sub">' + escapeHtml(limitToUse + ' / ' + filteredList.length + ' canales · Dial directo 0-9') + '</div>';
  sec.appendChild(head);
  var status = document.createElement('div');
  status.className = 'tv-epg-status';
  status.innerHTML = '<span id="tv-epg-status-text" role="status">' + escapeHtml(tvEpgStatusText()) + '</span><button type="button" class="tv-btn" id="tv-epg-refresh">' + escapeHtml(tvEpgCopy('Actualizar guía', 'Actualitzar guia', 'Refresh guide')) + '</button>';
  sec.appendChild(status);
  status.querySelector('button').onclick = function () { loadLiveEpg(true); };

  var start = tvTimelineStart();
  var axis = document.createElement('div');
  axis.className = 'tv-timeline-axis';
  axis.innerHTML = '<div class="tv-timeline-nav"><button type="button" class="tv-btn" data-shift="-3" aria-label="Previous hours">‹</button><button type="button" class="tv-btn" data-shift="0">' + escapeHtml(tvEpgCopy('Ahora','Ara','Now')) + '</button><button type="button" class="tv-btn" data-shift="3" aria-label="Next hours">›</button></div><div class="tv-timeline-hours"></div>';
  var hours = axis.querySelector('.tv-timeline-hours');
  for (var ti = 0; ti < 6; ti++) { var hour = document.createElement('span'); hour.textContent = tvTimelineTime(start + ti * tvTimelineHalfHour); hours.appendChild(hour); }
  var shiftButtons = axis.querySelectorAll('button[data-shift]');
  for (var bi=0;bi<shiftButtons.length;bi++) {
    shiftButtons[bi].onclick = function() {
      var delta = Number(this.getAttribute('data-shift'));
      tvTimelineOffset = delta === 0 ? 0 : Math.max(-6, Math.min(12, tvTimelineOffset + delta));
      renderLiveEpgGuideInto(containerEl);
      var nextFocus = containerEl.querySelector('button[data-shift="' + delta + '"]');
      if (nextFocus) nextFocus.focus();
    };
  }
  sec.appendChild(axis);
  var list = document.createElement('div');
  list.className = 'tv-epg-guide-list';
  if (!limitToUse) {
    var empty = document.createElement('div');
    empty.className = 'tv-epg-empty';
    empty.innerHTML =
      '<p>' + escapeHtml(tvEpgCopy('No hay canales para estos filtros.', 'No hi ha canals per a aquests filtres.', 'No channels match these filters.')) + '</p>' +
      '<div style="display:flex;gap:10px;justify-content:center;margin-top:10px;flex-wrap:wrap;">' +
      '<button type="button" class="tv-btn-primary" id="btn-epg-empty-reset" tabindex="0">' + escapeHtml(tvEpgCopy('Ver todos los canales', 'Veure tots els canals', 'Show all channels')) + '</button>' +
      '<button type="button" class="tv-btn" id="btn-epg-empty-dial54" tabindex="0">Movistar LaLiga TV · DIAL 54</button>' +
      '</div>';
    list.appendChild(empty);
    setTimeout(function () {
      var rBtn = document.getElementById('btn-epg-empty-reset');
      if (rBtn) {
        rBtn.onclick = function () {
          activeLiveSearch = '';
          activeLiveFilter = 'all';
          renderHubContent();
        };
      }
      var d54Btn = document.getElementById('btn-epg-empty-dial54');
      if (d54Btn) {
        d54Btn.onclick = function () {
          var allCh = catalogData && Array.isArray(catalogData.tdt) ? catalogData.tdt : [];
          for (var di = 0; di < allCh.length; di++) {
            if (allCh[di] && (allCh[di].id === 'mplus-laliga' || allCh[di].dial === 54)) {
              if (typeof unlockAudio === 'function') unlockAudio();
              if (typeof playTdtChannelOnTv === 'function') playTdtChannelOnTv(allCh[di], 0);
              return;
            }
          }
        };
      }
    }, 0);
  }
  var frag = document.createDocumentFragment();

  for (var i = 0; i < limitToUse; i++) {
    (function (ch) {
      var chEpg = catalogData.epg ? catalogData.epg[ch.id] : null;
      var nowTitle = chEpg && chEpg.now && chEpg.now.title ? chEpg.now.title : tvEpgUnknown();
      var nextTitle = chEpg && chEpg.next && chEpg.next.title
        ? ((chEpg.next.startLabel ? chEpg.next.startLabel + ' · ' : '') + chEpg.next.title)
        : '';
      var hasPct = chEpg && chEpg.now && typeof chEpg.progressPct === 'number' && isFinite(chEpg.progressPct);
      var pct = hasPct ? Math.max(0, Math.min(100, Math.round(chEpg.progressPct))) : null;
      var dialText = ch.dial ? String(ch.dial) : (ch.channelNumber ? String(ch.channelNumber) : '—');

      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'tv-epg-row';
      row.setAttribute('data-epg-channel-id', String(ch.id));
      row.tabIndex = 0;
      row.innerHTML =
        '<div class="tv-epg-dial">' + escapeHtml(dialText) + '</div>' +
        '<div class="tv-epg-channel">' +
        '<div class="tv-epg-channel-name">' + escapeHtml(ch.name || ch.title || 'Canal') + '</div>' +
        '<div class="tv-epg-channel-net">' + escapeHtml(ch.network || ch.category || 'TDT') + '</div>' +
        '</div>' +
        '<div class="tv-epg-program">' +
        '<div class="tv-epg-now">' + escapeHtml(nowTitle) + '</div>' +
        '<div class="tv-epg-progress"' + (pct === null ? ' style="display:none"' : '') + '><div class="tv-epg-progress-fill" style="width:' + (pct === null ? 0 : pct) + '%;"></div></div>' +
        '<div class="tv-epg-next">' + (nextTitle ? escapeHtml(tvEpgCopy('Siguiente: ', 'Següent: ', 'Next: ') + nextTitle) : '') + '</div>' +
        '</div>' +
        '<div class="tv-timeline-track">' + tvTimelineTrackHtml(chEpg, start, Date.now()) + '</div>';
      row.onfocus = function () {
        if (tvPrewarmTimer) clearTimeout(tvPrewarmTimer);
        tvPrewarmTimer = setTimeout(function () {
          if (typeof prewarmTdtChannelOnTv === 'function') {
            prewarmTdtChannelOnTv(ch, 0);
          }
        }, 240);
      };
      row.onclick = function () {
        lastHubFocusedEl = row;
        unlockAudio();
        playTdtChannelOnTv(ch, 0);
      };
      frag.appendChild(row);
    })(filteredList[i]);
  }

  list.appendChild(frag);
  sec.appendChild(list);
  containerEl.appendChild(sec);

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
      renderLiveEpgGuideInto(containerEl);
    };
    moreWrap.appendChild(moreBtn);
    containerEl.appendChild(moreWrap);
  }
  if (typeof invalidateTvFocusCache === 'function') invalidateTvFocusCache();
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

var tvSearchSequence = 0;
var tvSearchFinishedQuery = '';
var tvSearchErrorCount = 0;

function runTvSearch(queryStr) {
  var clean = String(queryStr || '').replace(/^\s+|\s+$/g, '');
  var requestId = ++tvSearchSequence;
  var requestLang = activeTvLang;
  catalogData.searchQuery = clean;
  catalogData.searchResults = [];
  tvSearchFinishedQuery = '';
  tvSearchErrorCount = 0;
  catalogData.searching = !!clean;
  if (activeHubTab === 'search') renderHubContent();
  if (!clean) return;
  var done = 0;
  var errors = 0;
  var movies = [];
  var series = [];
  var channels = [];
  var channelMatches = filterTdtChannels('all', clean);
  for (var c = 0; c < Math.min(18, channelMatches.length); c++) {
    channels.push({ _isTdt: true, tdt: channelMatches[c] });
  }
  function finishOne(error) {
    if (requestId !== tvSearchSequence || requestLang !== activeTvLang || catalogData.searchQuery !== clean) return;
    if (error) errors++;
    done++;
    if (done < 2) return;
    catalogData.searching = false;
    catalogData.searchResults = channels.concat(movies, series);
    tvSearchFinishedQuery = clean;
    tvSearchErrorCount = errors;
    if (activeHubTab === 'search' && activeScreen === 'hub') renderHubContent(true);
  }
  xhrJson('GET', '/api/catalog/movies?provider=all&query=' + encodeURIComponent(clean) + '&page=1&lang=' + encodeURIComponent(requestLang), null, function (err, d) {
    if (!err && d && Array.isArray(d.movies)) movies = d.movies.slice(0, 12);
    finishOne(err);
  });
  xhrJson('GET', '/api/catalog/series?provider=all&query=' + encodeURIComponent(clean) + '&lang=' + encodeURIComponent(requestLang) + '&page=1', null, function (err, d) {
    if (!err && d && Array.isArray(d.series)) series = d.series.slice(0, 12);
    finishOne(err);
  });
}

/* Cinema discovery presentation only; never alters channel or playback state. */
function tvCineKey(i,kind){return kind+':'+(Number(i.tmdbId)>0?String(i.tmdbId):String(i.title||i.id||'').toLowerCase()+'-'+(i.year||''));}
function tvCineHash(s){var h=2166136261;for(var i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0)/4294967296;}
function tvCinePool(items,kind){var seen={},out=[];for(var i=0;i<items.length;i++){var x=items[i];if(!x||!x.title)continue;var k=tvCineKey(x,kind);if(!seen[k]){seen[k]=true;out.push(x);}}return out;}
var tvCineTasteCache={},tvCineDailyCache={},tvCineTasteLoaded={},tvCineTasteRevision={};
function tvCineUid(){return typeof tvLibrary!=='undefined'&&tvLibrary.user&&tvLibrary.user.uid?String(tvLibrary.user.uid):'guest';}
function tvCineDefaultTaste(){return {enabled:true,genres:[],follows:[],feedback:{},exploration:35};}
function tvCineTaste(){var uid=tvCineUid(),v=tvCineTasteCache[uid];if(v)return v;try{v=JSON.parse(localStorage.getItem('riffan.cine.taste.v1.'+uid)||'null');}catch(e){}return tvCineTasteCache[uid]=v&&Array.isArray(v.genres)&&Array.isArray(v.follows)?v:tvCineDefaultTaste();}
function tvCineSaveTaste(value,done){var uid=tvCineUid();tvCineTasteRevision[uid]=(tvCineTasteRevision[uid]||0)+1;tvCineTasteCache[uid]=value;try{localStorage.setItem('riffan.cine.taste.v1.'+uid,JSON.stringify(value));}catch(e){}if(uid==='guest'){if(done)done(true);return;}xhrJson('PUT','/api/user/cine-taste',value,function(err,d){if(done)done(!err&&!!(d&&d.ok));});}
function tvCineFetchTaste(done){var uid=tvCineUid(),revision=tvCineTasteRevision[uid]||0;if(uid==='guest'){done(tvCineTaste());return;}xhrJson('GET','/api/user/cine-taste',null,function(err,d){if(uid!==tvCineUid())return;if(!err&&d&&d.ok){tvCineTasteLoaded[uid]=Date.now();if((tvCineTasteRevision[uid]||0)===revision&&d.taste&&Array.isArray(d.taste.genres)&&Array.isArray(d.taste.follows)){tvCineTasteCache[uid]=d.taste;try{localStorage.setItem('riffan.cine.taste.v1.'+uid,JSON.stringify(d.taste));}catch(e){}}}done(tvCineTaste());});}
function tvCinePrimeTaste(){var uid=tvCineUid();if(uid==='guest'||Date.now()-(tvCineTasteLoaded[uid]||0)<120000)return;tvCineTasteLoaded[uid]=Date.now();tvCineFetchTaste(function(){});}
function tvCineTastePanel(parent){
 var open=document.createElement('button');open.id='tv-cine-taste-open';open.type='button';open.className='tv-filter-pill';open.textContent='Mis gustos';parent.appendChild(open);var pane=document.createElement('section');pane.className='tv-section';pane.style.display='none';parent.appendChild(pane);
 function refresh(){if(typeof invalidateTvFocusCache==='function')invalidateTvFocusCache();}
 function button(label,fn){var b=document.createElement('button');b.type='button';b.className='tv-filter-pill';b.textContent=label;b.onclick=fn;pane.appendChild(b);return b;}
 function render(t){pane.innerHTML='';var heading=document.createElement('h2');heading.className='tv-section-title';heading.textContent='Tu perfil cinematográfico';pane.appendChild(heading);var status=document.createElement('p');status.textContent='Elige géneros y aplica. No modifica tu historial.';pane.appendChild(status);
 var enabled=button(t.enabled?'Personalización activada':'Personalización desactivada',function(){t.enabled=!t.enabled;enabled.textContent=t.enabled?'Personalización activada':'Personalización desactivada';enabled.setAttribute('aria-pressed',String(t.enabled));});enabled.setAttribute('aria-pressed',String(t.enabled));
 ['Acción','Thriller','Ciencia ficción','Comedia','Drama','Crimen','Terror','Romance','Animación','Aventura','Documental'].forEach(function(g){var b=button(g,function(){var at=t.genres.indexOf(g);if(at>=0)t.genres.splice(at,1);else t.genres.push(g);b.setAttribute('aria-pressed',String(t.genres.indexOf(g)>=0));b.textContent=(t.genres.indexOf(g)>=0?'✓ ':'')+g;});b.textContent=(t.genres.indexOf(g)>=0?'✓ ':'')+g;b.setAttribute('aria-pressed',String(t.genres.indexOf(g)>=0));});
 var explore=button('Descubrimiento: '+t.exploration+'%',function(){t.exploration=t.exploration>=80?20:t.exploration+20;explore.textContent='Descubrimiento: '+t.exploration+'%';});
 button('Restablecer preferencias',function(){render(tvCineDefaultTaste());});
 var apply=button('Aplicar y guardar',function(){apply.disabled=true;tvCineSaveTaste(t,function(ok){if(!parent.contains(pane))return;apply.disabled=false;status.textContent=ok?'Preferencias guardadas':'Guardadas solo en este dispositivo';if(ok){renderHubContent();var x=document.getElementById('tv-cine-taste-open');if(x)x.focus();}refresh();});});refresh();}
 open.onclick=function(){if(pane.style.display==='none'){pane.style.display='block';open.setAttribute('aria-expanded','true');tvCineFetchTaste(function(t){if(parent.contains(pane)&&pane.style.display!=='none')render(JSON.parse(JSON.stringify(t)));});}else{pane.style.display='none';open.setAttribute('aria-expanded','false');}refresh();};open.setAttribute('aria-expanded','false');
}
function tvCineDailyShelf(parent,pool,kind,seen){
 var day=new Date().toISOString().slice(0,10),k=kind+':'+activeTvLang+':'+day,selected=2+Math.floor(tvCineHash(day+kind)*4),slot=document.createElement('div');parent.appendChild(slot);
 function show(items){if(!parent.contains(slot)||!document.documentElement.contains(slot))return;var old={};pool.forEach(function(i){old[tvCineKey(i,kind)]=true;});var fresh=tvCineSort(tvCinePool(items,kind),kind).filter(function(i){return !old[tvCineKey(i,kind)]&&!seen[tvCineKey(i,kind)];}).slice(0,12);if(fresh.length){appendSection(slot,tvEpgCopy('Nuevos descubrimientos de hoy','Nous descobriments d’avui','Today’s discoveries'),'',fresh,'media',false);if(typeof invalidateTvFocusCache==='function')invalidateTvFocusCache();}}
 var entry=tvCineDailyCache[k];if(entry){if(entry.items)show(entry.items);else entry.callbacks.push(show);return;}
 if(Object.keys(tvCineDailyCache).length>8)tvCineDailyCache={};
 entry=tvCineDailyCache[k]={callbacks:[show]};setTimeout(function(){xhrJson('GET','/api/catalog/'+(kind==='tv'?'series':'movies')+'?provider=all&category=trending&sort=trending&page='+selected+'&lang='+encodeURIComponent(k.split(':')[1]),null,function(err,d){var items=d&&(d.items||d.movies||d.series);entry.items=!err&&Array.isArray(items)?items:[];entry.callbacks.forEach(function(fn){fn(entry.items);});entry.callbacks=[];});},650);
}

function tvCineSort(items,kind){var seed=new Date().toISOString().slice(0,10),weights={},lib=typeof tvLibrary!=='undefined'?tvLibrary:null,taste=tvCineTaste();
 var by={};items.forEach(function(i){by[tvCineKey(i,kind)]=i;});
 function train(i,w){var k=tvCineKey(i,kind),v=by[k];if(!v)return;(v.genres||[]).forEach(function(g){g=String(g).toLowerCase();weights[g]=(weights[g]||0)+w;});}
 if(taste.enabled&&lib){(lib.watchlist||[]).filter(function(i){return (i.mediaType==='tv'?'tv':'movie')===kind;}).forEach(function(i){train(i,4);});(lib.history||[]).filter(function(i){return (i.mediaType==='tv'?'tv':'movie')===kind&&Number(i.resumeTimeSec)>Number(i.durationSec)*.5;}).forEach(function(i){train(i,3);});}
 function score(i){var tags=(i.genres||[]).map(function(g){return String(g).toLowerCase();});var explicit=taste.enabled?(taste.genres||[]).concat(taste.follows||[]).filter(function(g){return tags.indexOf(String(g).toLowerCase())>=0;}).length*7:0;var f=taste.enabled&&(taste.feedback||{})[tvCineKey(i,kind)];return Math.min(30,explicit+tags.reduce(function(s,g){return s+(weights[g]||0);},0))*(100-Number(taste.exploration||0))/100+tvCineHash(seed+tvCineKey(i,kind))*12+(f==='love'?10:f==='like'?5:0);}
 return items.filter(function(i){var f=(taste.feedback||{})[tvCineKey(i,kind)];return !taste.enabled||(f!=='hide'&&f!=='seen');}).sort(function(a,b){return score(b)-score(a);});}
function tvCineExplorer(parent,pool,kind){
 var open=document.createElement('button');open.type='button';open.className='tv-filter-pill';open.textContent=tvEpgCopy('Explorar por autor, temática y saga','Explorar per autor, temàtica i saga','Explore by creator, theme and saga');parent.appendChild(open);
 var pane=document.createElement('section');pane.className='tv-section';pane.style.display='none';parent.appendChild(pane);
 var data={},group='themes',groups=[['themes','Temáticas'],['directors','Directores y creadores'],['people','Actores'],['collection','Sagas'],['countries','Países'],['decades','Épocas'],['duration','Duración'],['status','Series terminadas']];
 function refreshFocus(){if(typeof invalidateTvFocusCache==='function')invalidateTvFocusCache();}
 function btn(target,label,fn){var b=document.createElement('button');b.type='button';b.className='tv-filter-pill';b.textContent=label;b.onclick=fn;target.appendChild(b);return b;}
 function labels(i){var m=data[tvCineKey(i,kind)]||{},y=Number(i.year),r=Number(m.runtime);
  if(group==='themes')return (i.genres||[]).concat(m.genres||[],m.keywords||[]).slice(0,18);
  if(group==='decades')return y>1900?[Math.floor(y/10)*10+'s']:[];
  if(group==='duration')return r>0?[r<=90?'Hasta 90 min':r<=120?'90–120 min':'Más de 2 horas']:[];
  if(group==='status')return m.status==='Ended'||m.status==='Canceled'?['Historias con final']:m.seasons===1?['Una temporada']:[];
  return Array.isArray(m[group])?m[group]:m[group]?[m[group]]:[];
 }
 var content;
 function results(){if(!content)return;content.innerHTML='';var map={};pool.forEach(function(i){labels(i).forEach(function(label){label=String(label||'').trim();if(!label||label==='__proto__'||label==='constructor'||label==='prototype')return;if(!map[label])map[label]=[];if(map[label].indexOf(i)<0)map[label].push(i);});});
 var keys=Object.keys(map).sort(function(a,b){return map[b].length-map[a].length||a.localeCompare(b);});if(!keys.length){var empty=document.createElement('p');empty.textContent='Sin coincidencias todavía. Puedes cargar información adicional.';content.appendChild(empty);}
 var choices=document.createElement('div');choices.className='tv-cinema-switch';content.appendChild(choices);keys.slice(0,36).forEach(function(label){btn(choices,label+' · '+map[label].length,function(){content.innerHTML='';var back=btn(content,'← Explorar',function(){results();var first=content.querySelector('button');if(first)first.focus();});var follow=btn(content,(tvCineTaste().follows||[]).indexOf(label)>=0?'✓ Siguiendo':'Seguir '+label,function(){var t=JSON.parse(JSON.stringify(tvCineTaste())),i=t.follows.indexOf(label);if(i>=0)t.follows.splice(i,1);else t.follows.push(label);t.follows=t.follows.slice(-50);tvCineSaveTaste(t,function(ok){follow.textContent=(t.follows.indexOf(label)>=0?'✓ Siguiendo':'Seguir '+label)+(ok?'':' · local');});});var selected=map[label];if(group==='collection'&&kind==='movie'){selected=selected.slice().sort(function(a,b){var am=data[tvCineKey(a,kind)]||{},bm=data[tvCineKey(b,kind)]||{};return String(am.releaseDate||a.releaseDate||a.year||'9999').localeCompare(String(bm.releaseDate||b.releaseDate||b.year||'9999'))||String(a.title).localeCompare(String(b.title));});var taste=tvCineTaste(),lib=typeof tvLibrary!=='undefined'?tvLibrary:null;function seen(i){var k=tvCineKey(i,kind);return (taste.feedback||{})[k]==='seen'||!!(lib&&(lib.history||[]).some(function(h){return h.mediaType==='movie'&&tvCineKey(h,kind)===k&&Number(h.durationSec)>0&&Number(h.resumeTimeSec)/Number(h.durationSec)>=.92;}));}var info=document.createElement('p');info.textContent=selected.filter(seen).length+' de '+selected.length+' vistas · Orden de estreno · Selección disponible';content.appendChild(info);var next=selected.filter(function(i){return !seen(i);})[0];if(next)appendSection(content,'Siguiente en la saga','',[next],'media',false);}appendSection(content,label,'',selected,'media',true);refreshFocus();back.focus();});});refreshFocus();}
 function render(){pane.innerHTML='';var nav=document.createElement('div');nav.className='tv-cinema-switch';pane.appendChild(nav);groups.forEach(function(g){if(g[0]==='status'&&kind!=='tv')return;var b=btn(nav,g[1],function(){group=g[0];Array.prototype.forEach.call(nav.querySelectorAll('button'),function(n){n.setAttribute('aria-pressed',String(n===b));});results();});b.setAttribute('aria-pressed',String(group===g[0]));});var load=btn(pane,'Cargar información de autores y temas',function(){var ids=pool.filter(function(i){return Number(i.tmdbId)>0&&!data[tvCineKey(i,kind)];}).slice(0,12).map(function(i){return i.tmdbId;});if(!ids.length){load.textContent='Información cargada';return;}load.disabled=true;load.textContent='Cargando…';xhrJson('GET','/api/catalog/cine-discover-meta?kind='+kind+'&lang='+encodeURIComponent(activeTvLang)+'&ids='+ids.join(','),null,function(err,d){if(!parent.contains(pane))return;load.disabled=false;load.textContent=err?'Reintentar':'Cargar más información';if(!err&&d&&d.items){ids.forEach(function(id){data[kind+':'+id]=d.items[kind+':'+id]||{};});results();}});});content=document.createElement('div');pane.appendChild(content);results();}
 open.onclick=function(){if(pane.style.display==='none'){pane.style.display='block';render();open.setAttribute('aria-expanded','true');}else{pane.style.display='none';open.setAttribute('aria-expanded','false');}refreshFocus();};open.setAttribute('aria-expanded','false');
}

function tvCineShelves(parent,items,kind,hero){
 tvCinePrimeTaste();
 var pool=tvCineSort(tvCinePool(items,kind),kind),seen={};if(hero)seen[tvCineKey(hero,kind)]=true;
 function shelf(title,subtitle,candidates){var chosen=candidates.filter(function(i){return !seen[tvCineKey(i,kind)];}).slice(0,12);if(chosen.length<2)return;chosen.forEach(function(i){seen[tvCineKey(i,kind)]=true;});appendSection(parent,title,subtitle,chosen,'media',false);}
 var lib=typeof tvLibrary!=='undefined'?tvLibrary:null,taste=tvCineTaste(),personal=taste.enabled&&((lib&&(lib.history.length||lib.watchlist.length))||taste.genres.length||taste.follows.length);
 shelf(personal?tvEpgCopy('Para ti','Per a tu','For you'):tvEpgCopy('Selección de hoy','Selecció d’avui','Today’s picks'),'',pool);
 var groups={},terms=[['Atracos y crimen',/atraco|mafia|crime|crimen|heist/i],['Misterio y suspense',/misterio|thriller|mystery|suspense/i],['Otros universos',/ciencia ficci|science fiction|space|espacio|fantas/i],['En familia',/familia|family|animaci|animation/i],['Acción y aventura',/action|acci[oó]n|aventur/i],['Para desconectar',/comedia|comedy/i]];
 terms.forEach(function(t){groups[t[0]]=pool.filter(function(i){return t[1].test([i.overview,(i.genres||[]).join(' ')].join(' '));});});
 var keys=Object.keys(groups).sort(function(a,b){return groups[b].length-groups[a].length;});for(var j=0;j<Math.min(2,keys.length);j++)shelf(keys[j],'',groups[keys[j]]);
 shelf(tvEpgCopy('Joyas por descubrir','Joies per descobrir','Hidden gems'),'',pool.filter(function(i){return Number(i.rating)>=7.5;}));
 var remaining=pool.filter(function(i){return !seen[tvCineKey(i,kind)];});if(remaining.length)appendSection(parent,tvEpgCopy('Explorar catálogo','Explorar catàleg','Explore catalogue'),'',remaining,'media',true);
 tvCineExplorer(parent,tvCinePool(items,kind),kind);
 tvCineTastePanel(parent);
 tvCineDailyShelf(parent,pool,kind,seen);
 // Explicit on-demand deep pages; no extra requests on receiver boot.
 var button=document.createElement('button');button.type='button';button.className='tv-filter-pill';button.textContent=tvEpgCopy('Descubrir más','Descobrir més','Discover more');var next=2;var added=pool.slice();
 button.onclick=function(){if(next>5)return;button.disabled=true;var tab=activeHubTab;xhrJson('GET','/api/catalog/'+(kind==='tv'?'series':'movies')+'?provider=all&category=trending&sort=trending&page='+next+'&lang='+encodeURIComponent(activeTvLang),null,function(err,data){button.disabled=false;if(tab!==activeHubTab||!parent.contains(button))return;var a=data&&(data.items||data.movies||data.series);if(err||!Array.isArray(a)||!a.length){button.textContent=tvEpgCopy('No hay más resultados','No hi ha més resultats','No more results');return;}var old={};added.forEach(function(i){old[tvCineKey(i,kind)]=true;});var fresh=tvCinePool(a,kind).filter(function(i){return !old[tvCineKey(i,kind)];});added=added.concat(fresh);next++;if(fresh.length)appendSection(parent,tvEpgCopy('Más descubrimientos','Més descobriments','More discoveries')+' '+(next-2),'',fresh,'media',true);if(next>5)button.disabled=true;if(typeof invalidateTvFocusCache==='function')invalidateTvFocusCache();});};parent.appendChild(button);
}

function appendTvCinemaTabs(parent) {
  var group = document.createElement('nav');
  group.className = 'tv-cinema-switch';
  group.setAttribute('aria-label', tvEpgCopy('Catálogo de cine', 'Catàleg de cinema', 'Cinema catalogue'));
  var options = [
    { id: 'movies', label: tvEpgCopy('Películas', 'Pel·lícules', 'Movies') },
    { id: 'series', label: tvEpgCopy('Series', 'Sèries', 'Series') },
    { id: 'releases', label: tvEpgCopy('Estrenos', 'Estrenes', 'New releases') },
    { id: 'anime', label: 'Anime' }
  ];
  for (var i = 0; i < options.length; i++) {
    (function (option) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'tv-cinema-' + option.id;
      btn.className = 'tv-filter-pill' + (activeHubTab === option.id ? ' active' : '');
      btn.setAttribute('aria-pressed', activeHubTab === option.id ? 'true' : 'false');
      btn.textContent = option.label;
      btn.onclick = function () {
        selectHubTabProgrammatic(option.id);
        var next = document.getElementById('tv-cinema-' + option.id);
        if (next) next.focus();
      };
      group.appendChild(btn);
    })(options[i]);
  }
  parent.appendChild(group);
}

function appendTvCatalogState(parent) {
  var state = document.createElement('section');
  state.className = 'tv-empty-state';
  var heading = document.createElement('h2');
  heading.textContent = catalogData.loaded
    ? tvEpgCopy('Catálogo no disponible', 'Catàleg no disponible', 'Catalogue unavailable')
    : tvEpgCopy('Cargando catálogo…', 'Carregant catàleg…', 'Loading catalogue…');
  state.appendChild(heading);
  if (catalogData.loaded) {
    var retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'tv-btn-primary';
    retry.textContent = tvEpgCopy('Reintentar', 'Tornar-ho a provar', 'Try again');
    retry.onclick = function () {
      retry.disabled = true;
      catalogData.loaded = false;
      tvCatalogRetryCount = 0;
      renderHubContent();
      loadTvCatalog();
    };
    state.appendChild(retry);
  } else state.setAttribute('role', 'status');
  parent.appendChild(state);
}

function renderHubContent(focusFirstResult) {
  if (!hubDynamicContent) return;
  updateStageHeaderTitle(activeHubTab);
  hubDynamicContent.innerHTML = '';

  if (activeHubTab === 'search') {
    var searchHead = document.createElement('div');
    searchHead.className = 'tv-search-workspace-head';
    searchHead.innerHTML =
      '<div>' +
      '<div class="tv-search-workspace-title">' + escapeHtml(tvEpgCopy('Buscar en RiffanTV', 'Cercar a RiffanTV', 'Search RiffanTV')) + '</div>' +
      '<div class="tv-search-workspace-sub">' + escapeHtml(tvEpgCopy('Canales en directo, películas y series · Pulsa Volver o Atrás para salir', 'Canals en directe, pel·lícules i sèries · Prem Tornar o Enrere per sortir', 'Live channels, movies and series · Press Back to exit')) + '</div>' +
      '</div>' +
      '<button type="button" id="btn-search-back" class="tv-btn" tabindex="0">← ' + escapeHtml(tvEpgCopy('Volver', 'Tornar', 'Back')) + '</button>';
    hubDynamicContent.appendChild(searchHead);

    var panel = document.createElement('div');
    panel.className = 'tv-search-panel';
    panel.innerHTML =
      '<form id="tv-search-form" class="tv-search-row">' +
      '<input type="text" id="tv-search-input" class="tv-search-input" aria-label="' + escapeHtml(tvEpgCopy('Buscar contenido', 'Cercar contingut', 'Search content')) + '" placeholder="' + escapeHtml(tvT('searchPh')) + '" value="' + escapeHtml(catalogData.searchQuery) + '" tabindex="0" />' +
      '<button type="submit" class="tv-btn-primary" tabindex="0">' + escapeHtml(tvT('searchSubmit')) + '</button>' +
      '</form>' +
      '<div class="tv-chips-row">' +
      '<button type="button" class="tv-chip-btn" data-q="Movistar LaLiga" tabindex="0">Movistar LaLiga</button>' +
      '<button type="button" class="tv-chip-btn" data-q="DAZN LaLiga" tabindex="0">DAZN LaLiga</button>' +
      '<button type="button" class="tv-chip-btn" data-q="M+ Liga de Campeones" tabindex="0">Champions</button>' +
      '<button type="button" class="tv-chip-btn" data-q="La 1" tabindex="0">La 1 HD</button>' +
      '<button type="button" class="tv-chip-btn" data-q="Antena 3" tabindex="0">Antena 3</button>' +
      '<button type="button" class="tv-chip-btn" data-q="DAZN F1" tabindex="0">DAZN F1</button>' +
      '<button type="button" class="tv-chip-btn" data-q="Solo Leveling" tabindex="0">Solo Leveling</button>' +
      '</div>';
    hubDynamicContent.appendChild(panel);

    var instantLiveStrip = document.createElement('div');
    instantLiveStrip.id = 'tv-search-live-strip';
    hubDynamicContent.appendChild(instantLiveStrip);

    setTimeout(function () {
      var sBack = document.getElementById('btn-search-back');
      if (sBack) {
        sBack.onclick = function () {
          selectHubTabProgrammatic(window.__riffanLastHubTab || 'home');
        };
      }
      var sForm = document.getElementById('tv-search-form');
      var sInput = document.getElementById('tv-search-input');
      if (sForm && sInput) {
        sInput.oninput = function () {
          var val = sInput.value || '';
          if (val !== catalogData.searchQuery) {
            tvSearchSequence++;
            catalogData.searchResults = [];
            catalogData.searching = false;
            tvSearchFinishedQuery = '';
            tvSearchErrorCount = 0;
            var previous = document.getElementById('tv-search-results');
            if (previous && previous.parentNode) previous.parentNode.removeChild(previous);
          }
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

    var results = document.createElement('div');
    results.id = 'tv-search-results';
    results.setAttribute('aria-live', 'polite');
    hubDynamicContent.appendChild(results);
    if (catalogData.searching) {
      var ld = document.createElement('div');
      ld.className = 'tv-empty-state';
      ld.setAttribute('role', 'status');
      ld.textContent = tvT('searching');
      results.appendChild(ld);
    } else if (tvSearchFinishedQuery && tvSearchFinishedQuery === catalogData.searchQuery) {
      var foundChannels = [], foundMovies = [], foundSeries = [];
      for (var r = 0; r < catalogData.searchResults.length; r++) {
        var item = catalogData.searchResults[r];
        if (item._isTdt) foundChannels.push(item.tdt);
        else if (item.mediaType === 'tv') foundSeries.push(item);
        else foundMovies.push(item);
      }
      appendSection(results, tvEpgCopy('Canales', 'Canals', 'Channels'), '', foundChannels, 'tdt', false);
      appendSection(results, tvEpgCopy('Películas', 'Pel·lícules', 'Movies'), '', foundMovies, 'media', false);
      appendSection(results, tvEpgCopy('Series', 'Sèries', 'Series'), '', foundSeries, 'media', false);
      if (!catalogData.searchResults.length || tvSearchErrorCount) {
        var message = document.createElement('div');
        message.className = 'tv-empty-state';
        message.textContent = tvSearchErrorCount
          ? tvEpgCopy('No se han podido consultar todos los catálogos. Puedes volver a intentarlo.', 'No s’han pogut consultar tots els catàlegs.', 'Some catalogues could not be reached. Please try again.')
          : tvEpgCopy('No hay resultados. Prueba otro título o canal.', 'No hi ha resultats. Prova un altre títol o canal.', 'No results. Try another title or channel.');
        if (tvSearchErrorCount) {
          var retry = document.createElement('button');
          retry.type = 'button';
          retry.className = 'tv-btn';
          retry.textContent = tvEpgCopy('Reintentar', 'Tornar-ho a provar', 'Try again');
          retry.onclick = function () { runTvSearch(catalogData.searchQuery); };
          message.appendChild(retry);
        }
        results.appendChild(message);
      }
      if (focusFirstResult) setTimeout(function () {
        if (activeHubTab !== 'search' || activeScreen !== 'hub' || !document.body.contains(results)) return;
        var firstRes = results.querySelector('.tv-card') || results.querySelector('button') || document.getElementById('tv-search-input');
        if (firstRes && firstRes.focus) firstRes.focus();
      }, 40);
    } else if (catalogData.searchQuery) {
      renderSearchInstantChannels(instantLiveStrip, catalogData.searchQuery);
    }
    if (typeof invalidateTvFocusCache === 'function') invalidateTvFocusCache();
    return;
  }

  if (activeHubTab === 'home') {
    var featured = catalogData.cinemaReleases[0] || catalogData.movies[0] || catalogData.newSeasons[0];
    var hero = buildHeroCard(featured, true);
    if (hero) hubDynamicContent.appendChild(hero);
    // Deduplicate hero title from the first visible cinema row (Netflix / Max editorial flow)
    var releasesForRail = catalogData.cinemaReleases || [];
    if (featured && releasesForRail.length > 0) {
      var filteredRel = [];
      for (var ri = 0; ri < releasesForRail.length; ri++) {
        if (releasesForRail[ri] && releasesForRail[ri].title !== featured.title) {
          filteredRel.push(releasesForRail[ri]);
        }
      }
      releasesForRail = filteredRel;
    }

    if (typeof tvAppendContinueWatching === 'function') {
      var resumeSection = document.createElement('div'); resumeSection.id = 'tv-home-resume';
      hubDynamicContent.appendChild(resumeSection);
      tvAppendContinueWatching(resumeSection);
    }
    hubDynamicContent.appendChild(buildQuickActionDock());
    appendSection(hubDynamicContent, tvT('secReleasesTitle'), '', releasesForRail, 'media', false);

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

    appendSection(hubDynamicContent, tvT('secSeasonsTitle'), tvT('secSeasonsSub'), catalogData.newSeasons, 'media', false);
    appendSection(hubDynamicContent, tvT('secMoviesTitle'), tvT('secMoviesSub'), catalogData.movies, 'media', false);
    if (catalogData.kidsMovies && catalogData.kidsMovies.length > 0) {
      appendSection(hubDynamicContent, 'Niños en Español · Cine Familiar', 'Películas de animación y dibujos en castellano', catalogData.kidsMovies, 'media', false);
    }
    appendSection(hubDynamicContent, tvT('secAnimeTitle'), tvT('secAnimeSub'), catalogData.anime, 'media', false);
  } else if (activeHubTab === 'tdt') {
    var isEpgMode = window.__riffanTvLiveViewMode === 'epg';
    var validLiveFilters = {
      es_priority: true,
      es_tdt: true,
      es_sports: true,
      es_docs_cine: true,
      es_regional: true,
      intl_all: true,
      all: true
    };
    if (!validLiveFilters[activeLiveFilter]) {
      activeLiveFilter = 'es_priority';
    }

    var filters = [
      { key: 'es_priority', label: tvEpgCopy('Destacados', 'Destacats', 'Featured') },
      { key: 'es_tdt', label: tvT('filterEsTdt') },
      { key: 'es_sports', label: tvEpgCopy('Deportes M+ · DAZN', 'Esports M+ · DAZN', 'Sports') },
      { key: 'es_docs_cine', label: tvT('filterEsDocsCine') },
      { key: 'es_regional', label: tvT('filterRegionalEs') },
      { key: 'intl_all', label: tvEpgCopy('Internacional', 'Internacional', 'International') },
      { key: 'all', label: tvT('filterAll') + ' (' + catalogData.tdt.length + ')' }
    ];

    var liveToolbar = document.createElement('div');
    liveToolbar.className = 'tv-live-toolbar';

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
        fb.setAttribute('aria-pressed', activeLiveFilter === fObj.key ? 'true' : 'false');
        fb.onclick = function () {
          activeLiveFilter = fObj.key;
          activeLiveVisibleLimit = 36;
          renderHubContent();
          setTimeout(function () {
            var activePill = hubDynamicContent.querySelector('.tv-filter-pill[data-filter="' + fObj.key + '"]');
            if (activePill && activePill.focus) activePill.focus();
          }, 20);
        };
        filterRow.appendChild(fb);
      })(filters[f]);
    }
    liveToolbar.appendChild(filterRow);

    var epgToggleBtn = document.createElement('button');
    epgToggleBtn.type = 'button';
    epgToggleBtn.id = 'btn-live-epg-toggle';
    epgToggleBtn.className = 'tv-btn tv-live-epg-pill' + (isEpgMode ? ' active-epg' : '');
    epgToggleBtn.tabIndex = 0;
    epgToggleBtn.setAttribute('aria-pressed', isEpgMode ? 'true' : 'false');
    epgToggleBtn.textContent = isEpgMode
      ? tvEpgCopy('Canales', 'Canals', 'Channels')
      : tvEpgCopy('Guía EPG', 'Guia EPG', 'EPG Guide');
    epgToggleBtn.onclick = function () {
      window.__riffanTvLiveViewMode = window.__riffanTvLiveViewMode === 'epg' ? 'grid' : 'epg';
      renderHubContent();
      setTimeout(function () {
        var toggle = document.getElementById('btn-live-epg-toggle');
        if (toggle && toggle.focus) toggle.focus();
      }, 20);
    };
    liveToolbar.appendChild(epgToggleBtn);
    hubDynamicContent.appendChild(liveToolbar);

    var resultsWrap = document.createElement('div');
    resultsWrap.id = 'tv-live-results-wrap';
    hubDynamicContent.appendChild(resultsWrap);
    if (window.__riffanTvLiveViewMode === 'epg') {
      renderLiveEpgGuideInto(resultsWrap);
    } else {
      renderLiveChannelGridInto(resultsWrap);
    }
  } else if (activeHubTab === 'futbol') {
    if (typeof window.renderTvFutbolInto === 'function') {
      window.renderTvFutbolInto(hubDynamicContent);
    }
  } else if (activeHubTab === 'champions') {
    if (typeof window.renderTvChampionsInto === 'function') {
      window.renderTvChampionsInto(hubDynamicContent);
    }
  } else if (activeHubTab === 'releases') {
    appendTvCinemaTabs(hubDynamicContent);
    var rHero = buildHeroCard(catalogData.cinemaReleases[0] || catalogData.newSeasons[0], false);
    if (rHero) hubDynamicContent.appendChild(rHero);
    appendSection(hubDynamicContent, tvT('secReleasesTitle'), tvT('releasesAllSub'), catalogData.cinemaReleases, 'media', true);
    appendSection(hubDynamicContent, tvT('seasonsAllTitle'), tvT('seasonsAllSub'), catalogData.newSeasons, 'media', true);
  } else if (activeHubTab === 'movies') {
    appendTvCinemaTabs(hubDynamicContent);
    var mList=tvCinePool((catalogData.movies||[]),'movie');
    var mFeat=tvCineSort(mList,'movie')[0];
    var mHero=buildHeroCard(mFeat,false);
    if(mHero)hubDynamicContent.appendChild(mHero);
    if(mList.length){if(/(?:[?&])legacyCine(?:[=&]|$)/.test(location.search))appendSection(hubDynamicContent,tvT('moviesCatalogTitle'),'',mList,'media',true);else tvCineShelves(hubDynamicContent,mList,'movie',mFeat);}
    else appendTvCatalogState(hubDynamicContent);
  } else if (activeHubTab === 'series') {
    appendTvCinemaTabs(hubDynamicContent);
    var sList=tvCinePool((catalogData.series||[]),'tv');
    var sFeat=tvCineSort(sList,'tv')[0];
    var sHero=buildHeroCard(sFeat,false);
    if(sHero)hubDynamicContent.appendChild(sHero);
    if(sList.length){if(/(?:[?&])legacyCine(?:[=&]|$)/.test(location.search))appendSection(hubDynamicContent,tvT('seriesCatalogTitle'),'',sList,'media',true);else tvCineShelves(hubDynamicContent,sList,'tv',sFeat);}
    else appendTvCatalogState(hubDynamicContent);
  } else if (activeHubTab === 'anime') {
    appendTvCinemaTabs(hubDynamicContent);
    var aHero = buildHeroCard(catalogData.anime[0], false);
    if (aHero) hubDynamicContent.appendChild(aHero);
    appendSection(hubDynamicContent, tvT('secAnimeTitle'), tvT('animeCatalogSub'), catalogData.anime, 'media', true);
  } else if (activeHubTab === 'kids') {
    renderSpanishKidsHubInto(hubDynamicContent);
  } else if (activeHubTab === 'library') {
    if (typeof renderTvLibraryInto === 'function') renderTvLibraryInto(hubDynamicContent);
  } else if (activeHubTab === 'music') {
    if (typeof renderTvMusicInto === 'function') renderTvMusicInto(hubDynamicContent);
  } else if (activeHubTab === 'games') {
    if (typeof window.renderTvGamesCatalogInto === 'function') {
      window.renderTvGamesCatalogInto(hubDynamicContent);
    }
  } else if (activeHubTab === 'aircast') {
    if (typeof window.renderTvAirCastInto === 'function') {
      window.renderTvAirCastInto(hubDynamicContent);
    }
  }
  if (typeof invalidateTvFocusCache === 'function') invalidateTvFocusCache();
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
    '<h1 class="tv-kids-title">' + escapeHtml(tvEpgCopy('Infantil', 'Infantil', 'Kids')) + '</h1>' +
    '<div class="tv-kids-sub">' + escapeHtml(tvEpgCopy('Dibujos, cine familiar y televisión en español', 'Dibuixos, cinema familiar i televisió en castellà', 'Cartoons, family films and Spanish-language TV')) + '</div>' +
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
    appendSection(container, tvEpgCopy('Canales en directo', 'Canals en directe', 'Live channels'), '', kidsCh, 'tdt', false);
  }
  if (catalogData.kidsSeries && catalogData.kidsSeries.length > 0) {
    appendSection(container, tvEpgCopy('Series infantiles', 'Sèries infantils', 'Kids series'), '', catalogData.kidsSeries, 'media', false);
  }
  if (catalogData.kidsMovies && catalogData.kidsMovies.length > 0) {
    appendSection(container, tvEpgCopy('Películas familiares', 'Pel·lícules familiars', 'Family movies'), '', catalogData.kidsMovies, 'media', false);
  }
}

function renderProgressiveIfSafe(immediate) {
  if (!catalogData.loaded) return;
  if (activeScreen !== 'hub') return;
  var runRender = function () {
    tvProgressiveRenderTimer = null;
    if (!catalogData.loaded || activeScreen !== 'hub' || activeHubTab === 'library' || activeHubTab === 'music' || activeHubTab === 'search' || activeHubTab === 'games' || activeHubTab === 'futbol' || activeHubTab === 'aircast') return;
    if (typeof getFocusableRoot === 'function' && getFocusableRoot() !== hubScreen) return;
    var activeEl = document.activeElement;
    if (activeEl && activeEl.tagName === 'INPUT') return;
    if (activeEl && hubDynamicContent && hubDynamicContent.contains(activeEl)) {
      var key = activeEl.getAttribute('data-tv-focus-key');
      if (!key) {
        if (activeHubTab === 'home' && !document.getElementById('btn-hero-play') && (catalogData.cinemaReleases.length || catalogData.movies.length || catalogData.newSeasons.length)) {
          var controlId = activeEl.id;
          renderHubContent();
          var replacement = controlId && document.getElementById(controlId);
          if (replacement) replacement.focus();
        }
        return;
      }
      var section = activeEl.parentNode && activeEl.parentNode.parentNode;
      var label = section && section.getAttribute && section.getAttribute('aria-label');
      var oldScroll = hubScrollBody ? hubScrollBody.scrollTop : 0;
      var oldHorizontal = activeEl.parentNode.scrollLeft || 0;
      renderHubContent();
      var cards = hubDynamicContent.querySelectorAll('[data-tv-focus-key]');
      var candidate = null;
      for (var c = 0; c < cards.length; c++) {
        if (cards[c].getAttribute('data-tv-focus-key') !== key) continue;
        if (!candidate) candidate = cards[c];
        var container = cards[c].parentNode && cards[c].parentNode.parentNode;
        if (label && container && container.getAttribute && container.getAttribute('aria-label') === label) { candidate = cards[c]; break; }
      }
      if (candidate) {
        candidate.focus();
        candidate.parentNode.scrollLeft = oldHorizontal;
        if (hubScrollBody) hubScrollBody.scrollTop = oldScroll;
      } else {
        var current = document.querySelector('#hub-nav-tabs [aria-current="page"]');
        if (current) current.focus();
      }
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
  var hours = hubDynamicContent.querySelectorAll('.tv-timeline-hours span');
  for (var hi = 0; hi < hours.length; hi++) hours[hi].textContent = tvTimelineTime(tvTimelineStart() + hi * tvTimelineHalfHour);
  var cards = hubDynamicContent.querySelectorAll('.tv-card[data-tdt-id], .tv-epg-row[data-epg-channel-id]');
  for (var i = 0; i < cards.length; i++) {
    var card = cards[i];
    var id = card.getAttribute('data-tdt-id') || card.getAttribute('data-epg-channel-id');
    var chEpg = id ? catalogData.epg[id] : null;
    var nowEl = card.querySelector('.tv-channel-epg-now, .tv-epg-now');
    if (nowEl) nowEl.textContent = chEpg && chEpg.now && chEpg.now.title ? chEpg.now.title : tvEpgUnknown();
    var fillEl = card.querySelector('.tv-channel-epg-fill, .tv-epg-progress-fill');
    if (fillEl && fillEl.parentNode) {
      var pct = chEpg && chEpg.now && typeof chEpg.progressPct === 'number' && isFinite(chEpg.progressPct) ? Math.max(0, Math.min(100, chEpg.progressPct)) : null;
      fillEl.parentNode.style.display = pct === null ? 'none' : '';
      fillEl.style.width = (pct === null ? 0 : pct) + '%';
    }
    var timeline = card.querySelector('.tv-timeline-track');
    if (timeline) timeline.innerHTML = tvTimelineTrackHtml(chEpg, tvTimelineStart(), Date.now());
    var nextEl = card.querySelector('.tv-epg-next');
    if (nextEl) nextEl.textContent = chEpg && chEpg.next && chEpg.next.title ? tvEpgCopy('Siguiente: ', 'Següent: ', 'Next: ') + (chEpg.next.startLabel ? chEpg.next.startLabel + ' · ' : '') + chEpg.next.title : '';
  }
  if (typeof invalidateTvFocusCache === 'function') invalidateTvFocusCache();
}

function prewarmFlagshipChannels() {
  // Disabled auto-extraction of Antena 3 / flagship third-party channels at TV startup
  // so TV boots quietly and only tunes live streams when explicitly selected by the user.
  return;
}

function updateTvEpgStatus() {
  var el = document.getElementById('tv-epg-status-text');
  if (el) el.textContent = tvEpgStatusText();
}
function loadLiveEpg(force) {
  if (tvEpgLoading) return;
  tvEpgLoading = true;
  updateTvEpgStatus();
  xhrJson('GET', force ? '/api/epg/live?refresh=1' : '/api/epg/live', null, function (err, d) {
    tvEpgLoading = false;
    tvEpgFailed = !!err || !d || !d.epg || typeof d.epg !== 'object' || Array.isArray(d.epg);
    if (!tvEpgFailed) {
      tvEpgLastUpdate = Date.now();
      catalogData.epg = d.epg;
      if (catalogData.loaded && (activeHubTab === 'tdt' || activeHubTab === 'home')) updateTdtEpgCardsInPlace();
    }
    updateTvEpgStatus();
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
var tvCatalogWave2Timer = null;
var tvCatalogLoadSeq = 0;

function loadTvCatalog() {
  tvCatalogLoadSeq += 1;
  var loadSeq = tvCatalogLoadSeq;
  if (tvCatalogWave2Timer) {
    clearTimeout(tvCatalogWave2Timer);
    tvCatalogWave2Timer = null;
  }

  var pending = 10;
  var anySuccess = false;
  function onPartialReady() {
    if (loadSeq !== tvCatalogLoadSeq) return;
    var hasAny =
      catalogData.tdt.length > 0 ||
      catalogData.cinemaReleases.length > 0 ||
      catalogData.movies.length > 0 ||
      catalogData.series.length > 0 ||
      catalogData.kidsMovies.length > 0;
    if (hasAny && !catalogData.loaded) {
      catalogData.loaded = true;
      if (activeHubTab !== 'library' && activeHubTab !== 'music' && activeHubTab !== 'search') renderHubContent();
    } else if (hasAny) {
      renderProgressiveIfSafe();
    }
  }
  function checkDone() {
    if (loadSeq !== tvCatalogLoadSeq) return;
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

  // Wave 1 (immediate): critical live TV, latest releases & EPG
  var tdtPlatform = (typeof isTizenDevice !== 'undefined' && isTizenDevice)
    ? 'tizen'
    : ((typeof isWebOsDevice !== 'undefined' && isWebOsDevice) ? 'webos' : 'tv');
  xhrJson('GET', '/api/catalog/tdt?device=tv&platform=' + encodeURIComponent(tdtPlatform), null, function (err, d) {
    if (loadSeq !== tvCatalogLoadSeq) return;
    if (!err && d && Array.isArray(d.channels)) {
      anySuccess = true;
      catalogData.tdtBase = d.channels;
      try {
        localStorage.setItem(TV_TDT_SNAP_KEY, JSON.stringify({ ts: Date.now(), channels: d.channels.slice(0, 60) }));
      } catch (e) {}
    }
    mergeTvLiveCatalog();
    try {
      var sp = window.location && window.location.search ? String(window.location.search) : '';
      var chMatch = sp.match(/[?&]channel=([^&#]+)/i);
      if (chMatch && chMatch[1] && !window.__RIFFAN_INITIAL_CHANNEL_TUNED__) {
        var wantCh = decodeURIComponent(chMatch[1]).trim().toLowerCase();
        var list = catalogData.tdt || [];
        var found = null;
        for (var ci = 0; ci < list.length; ci++) {
          var item = list[ci];
          if (!item) continue;
          var cid = String(item.id || '').toLowerCase();
          var cname = String(item.name || '').toLowerCase().replace(/\s+/g, '');
          if (cid === wantCh || cid === 'tdt-' + wantCh.replace(/^tdt-/, '') || cname === wantCh.replace(/[-_\s]+/g, '')) {
            found = item;
            break;
          }
        }
        if (found && typeof playTdtChannelOnTv === 'function') {
          window.__RIFFAN_INITIAL_CHANNEL_TUNED__ = true;
          setTimeout(function () {
            playTdtChannelOnTv(found, 0);
          }, 120);
        }
      }
    } catch (eTune) {}
    checkDone();
  });
  xhrJson('GET', '/api/catalog/latest-releases?lang=' + encodeURIComponent(activeTvLang), null, function (err, d) {
    if (loadSeq !== tvCatalogLoadSeq) return;
    if (!err && d) {
      anySuccess = true;
      if (Array.isArray(d.cinemaReleases)) catalogData.cinemaReleases = d.cinemaReleases;
      if (Array.isArray(d.newSeasons)) catalogData.newSeasons = d.newSeasons;
    }
    checkDone();
  });
  function loadSharedLiveBucket(url, field) {
    xhrJson('GET', url, null, function (err, data) {
      if (loadSeq !== tvCatalogLoadSeq) return;
      if (!err && data && Array.isArray(data.channels)) {
        anySuccess = true;
        catalogData[field] = data.channels;
        mergeTvLiveCatalog();
      }
      checkDone();
    });
  }
  loadSharedLiveBucket('/api/rbtv/channels', 'rbtvChannels');
  loadSharedLiveBucket('/api/belix/channels', 'belixChannels');
  loadLiveEpg();

  // Wave 2 (deferred ~600ms): secondary catalogs to keep Smart TV boot fast & responsive
  tvCatalogWave2Timer = setTimeout(function () {
    tvCatalogWave2Timer = null;
    if (loadSeq !== tvCatalogLoadSeq) return;
    xhrJson('GET', '/api/catalog/movies?provider=all&category=trending&page=1&lang=' + encodeURIComponent(activeTvLang), null, function (err, d) {
      if (loadSeq !== tvCatalogLoadSeq) return;
      if (!err && d && Array.isArray(d.movies)) {
        anySuccess = true;
        catalogData.movies = d.movies;
      }
      checkDone();
    });
    xhrJson('GET', '/api/catalog/series?provider=all&category=trending&page=1&lang=' + encodeURIComponent(activeTvLang), null, function (err, d) {
      if (loadSeq !== tvCatalogLoadSeq) return;
      if (!err && d && Array.isArray(d.series)) {
        anySuccess = true;
        catalogData.series = d.series;
      }
      checkDone();
    });
    xhrJson('GET', '/api/catalog/series?provider=crunchyroll&category=trending&page=1&lang=' + encodeURIComponent(activeTvLang), null, function (err, d) {
      if (loadSeq !== tvCatalogLoadSeq) return;
      if (!err && d && Array.isArray(d.series)) {
        anySuccess = true;
        catalogData.anime = d.series;
      }
      checkDone();
    });
    xhrJson('GET', '/api/catalog/world-tv', null, function (err, d) {
      if (loadSeq !== tvCatalogLoadSeq) return;
      if (!err && d && Array.isArray(d.channels)) {
        anySuccess = true;
        catalogData.worldTv = d.channels;
      }
      mergeTvLiveCatalog();
      checkDone();
    });
    xhrJson('GET', '/api/catalog/movies?category=kids&page=1&lang=es', null, function (err, d) {
      if (loadSeq !== tvCatalogLoadSeq) return;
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
      if (loadSeq !== tvCatalogLoadSeq) return;
      if (!err && d && Array.isArray(d.series)) {
        anySuccess = true;
        for (var ks = 0; ks < d.series.length; ks++) {
          if (d.series[ks]) d.series[ks]._forceEs = true;
        }
        catalogData.kidsSeries = d.series;
      }
      checkDone();
    });
  }, 600);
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
      if (clip && clip.clipUrl) {
        var goalTitle = '⚽ ¡GOL! ' + (clip.goalScorer || clip.team || '') + (clip.matchMinute ? ' (' + clip.matchMinute + '\')' : '');
        var goalSub = clip.matchTeams || '';
        if (typeof unlockAudio === 'function') unlockAudio();
        if (typeof applyVideoState === 'function') {
          isLocalPlayback = true;
          isPaired = false;
          activeLiveChannel = null;
          if (typeof switchTvScreen === 'function') switchTvScreen('player');
          var clipMode = /\.m3u8(\?|$)/i.test(clip.clipUrl) ? 'hls' : 'direct';
          applyVideoState({
            mode: clipMode,
            url: clip.clipUrl,
            title: goalTitle,
            subtitle: goalSub,
            isPlaying: true,
            isLive: false,
            currentTime: 0
          }, true);
        }
      }
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    };
  }

  setTimeout(function () {
    if (toast.parentNode) toast.parentNode.removeChild(toast);
  }, 10000);
}

setInterval(checkTvAutoGoals, 15000);
