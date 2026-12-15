// ===================================================================
// SMART TV 10-FOOT FÚTBOL MATCHBOARD & MATCH DETAIL/SIGNALS MODAL (ES5)
// ===================================================================
(function () {
  var CACHE_TTL_MS = 90000;
  var DETAILS_TTL_MS = 120000;

  var futState = {
    statusTab: 'all',
    autoLiveAppliedToday: false,
    dayOffset: 0,
    calendarScope: '',
    searchQuery: '',
    loading: false,
    matches: [],
    cacheByKey: {},
    fetchSeq: 0,
    searchDebounce: null,
    modalMatch: null,
    modalTab: 'signals',
    modalLangFilter: 'ALL',
    detailsCache: {},
    detailsLoadingKey: '',
    detailsSeq: 0
  };

  function futText(key, fallback) {
    if (typeof tvT === 'function') {
      var val = tvT(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function esc(val) {
    if (typeof escapeHtml === 'function') return escapeHtml(val);
    return String(val || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeStr(s) {
    var txt = String(s || '').toLowerCase();
    try {
      if (typeof txt.normalize === 'function') {
        txt = txt.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      }
    } catch (e) {}
    return txt;
  }

  function getDeviceTz() {
    try {
      if (window.Intl && typeof window.Intl.DateTimeFormat === 'function') {
        var resolved = window.Intl.DateTimeFormat().resolvedOptions();
        if (resolved && resolved.timeZone) return resolved.timeZone;
      }
    } catch (e) {}
    return 'Europe/Madrid';
  }

  function getDateInfoForOffset(offset) {
    var now = new Date();
    var target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    var y = target.getFullYear();
    var m = target.getMonth() + 1;
    var d = target.getDate();
    var dateKey = String(y) + (m < 10 ? '0' + m : String(m)) + (d < 10 ? '0' + d : String(d));
    var label;
    if (offset === 0) label = futText('futToday', 'Hoy');
    else if (offset === -1) label = futText('futYesterday', 'Ayer');
    else if (offset === 1) label = futText('futTomorrow', 'Mañana');
    else {
      var daysEs = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
      var monthsEs = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
      label = daysEs[target.getDay()] + ' ' + d + ' ' + monthsEs[target.getMonth()];
    }
    return { dateKey: dateKey, label: label };
  }

  function isBarcaMadridMatch(m) {
    var hay = normalizeStr((m.homeTeam || '') + ' ' + (m.awayTeam || '') + ' ' + (m.homeShort || '') + ' ' + (m.awayShort || ''));
    return /real madrid|r\.?\s*madrid|barcelona|fc barcelona|barca|atletico de madrid|atletico madrid|\bfcb\b|\brma\b/.test(hay);
  }

  function getGroupPriorityRank(groupTitle, matchesInGroup) {
    var t = normalizeStr(groupTitle);
    var hasLive = false;
    var hasSpainClub = false;
    for (var i = 0; i < matchesInGroup.length; i++) {
      if (matchesInGroup[i].statusState === 'live') hasLive = true;
      if (isBarcaMadridMatch(matchesInGroup[i])) hasSpainClub = true;
    }
    var score = 100;
    if (hasLive) score -= 60;
    if (hasSpainClub) score -= 25;
    if (t.indexOf('champions league') !== -1 || t.indexOf('ucl') !== -1) score -= 30;
    else if (t.indexOf('laliga') !== -1 || t.indexOf('la liga') !== -1 || t.indexOf('primera division') !== -1) score -= 28;
    else if (t.indexOf('seleccion') !== -1 || t.indexOf('world cup') !== -1 || t.indexOf('nations league') !== -1 || t.indexOf('euro') !== -1) score -= 24;
    else if (t.indexOf('copa del rey') !== -1 || t.indexOf('premier league') !== -1) score -= 20;
    else if (t.indexOf('europa league') !== -1 || t.indexOf('serie a') !== -1 || t.indexOf('bundesliga') !== -1 || t.indexOf('ligue 1') !== -1) score -= 14;
    return score;
  }

  function matchesSearchTerm(m, qNorm) {
    if (!qNorm) return true;
    var parts = qNorm.replace(/^\s+|\s+$/g, '').split(/\s+/);
    var hay = normalizeStr(
      (m.homeTeam || '') + ' ' +
      (m.awayTeam || '') + ' ' +
      (m.homeShort || '') + ' ' +
      (m.awayShort || '') + ' ' +
      (m.leagueName || '') + ' ' +
      (m.groupTitle || '') + ' ' +
      (m.regionName || '') + ' ' +
      (m.spanishBroadcaster && m.spanishBroadcaster.name ? m.spanishBroadcaster.name : '')
    );
    if (Array.isArray(m.channels)) {
      for (var c = 0; c < m.channels.length; c++) {
        if (m.channels[c] && m.channels[c].label) {
          hay += ' ' + normalizeStr(m.channels[c].label);
        }
      }
    }
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] && hay.indexOf(parts[i]) === -1) return false;
    }
    return true;
  }

  function buildTrackPlayChannel(m) {
    return {
      id: 'fut-' + (m.id || m.eventId || Date.now()),
      name: (m.homeTeam || 'Local') + ' vs ' + (m.awayTeam || 'Visitante'),
      network: (m.spanishBroadcaster && m.spanishBroadcaster.name) ? m.spanishBroadcaster.name : (m.leagueName || 'Fútbol HD'),
      quality: '1080p HD',
      channels: Array.isArray(m.channels) ? m.channels : []
    };
  }

  function playMatchSignalAt(m, trackIdx) {
    if (!m || !Array.isArray(m.channels) || !m.channels.length) {
      if (typeof showToast === 'function') showToast(futText('futNoSignals', 'Sin señales disponibles todavía.'));
      return;
    }
    var idx = typeof trackIdx === 'number' && trackIdx >= 0 && trackIdx < m.channels.length ? trackIdx : 0;
    if (typeof unlockAudio === 'function') unlockAudio();
    if (typeof closeTvMatchModal === 'function') window.closeTvMatchModal();
    if (typeof playTdtChannelOnTv === 'function') {
      playTdtChannelOnTv(buildTrackPlayChannel(m), idx, false);
    }
  }

  function fetchBoardForState(container, forceRefresh) {
    var info = getDateInfoForOffset(futState.dayOffset);
    var langCode = (typeof activeTvLang === 'string' && activeTvLang) ? activeTvLang : 'es';
    var cacheKey = info.dateKey + '|' + futState.calendarScope + '|' + langCode;
    var cached = futState.cacheByKey[cacheKey];
    if (!forceRefresh && cached && (Date.now() - cached.at < CACHE_TTL_MS)) {
      futState.matches = cached.matches;
      futState.loading = false;
      paintFutbolScreen(container);
      return;
    }

    var seq = ++futState.fetchSeq;
    futState.loading = true;
    paintFutbolScreen(container);

    var safetyTimer = setTimeout(function () {
      if (seq !== futState.fetchSeq) return;
      if (futState.loading) {
        futState.loading = false;
        if (typeof activeHubTab === 'string' && activeHubTab === 'futbol') {
          paintFutbolScreen(container || document.getElementById('hub-dynamic-content'));
        }
      }
    }, 5500);

    var url =
      '/api/sports/football-board?date=' + encodeURIComponent(info.dateKey) +
      '&lang=' + encodeURIComponent(langCode) +
      '&tz=' + encodeURIComponent(getDeviceTz());
    if (futState.calendarScope) {
      url += '&calendar=' + encodeURIComponent(futState.calendarScope);
    }

    xhrJson('GET', url, null, function (err, data) {
      clearTimeout(safetyTimer);
      if (seq !== futState.fetchSeq) return;
      futState.loading = false;
      if (!err && data && Array.isArray(data.matches)) {
        futState.matches = data.matches;
        futState.cacheByKey[cacheKey] = { at: Date.now(), matches: data.matches };
        if (futState.dayOffset === 0 && !futState.autoLiveAppliedToday && !futState.calendarScope) {
          futState.autoLiveAppliedToday = true;
          // Keep 'all' active by default so live matches sit pinned at top alongside today's schedule (zero empty screen)
          futState.statusTab = 'all';
        }
      } else if (!cached) {
        futState.matches = [];
      }
      if (typeof activeHubTab === 'string' && activeHubTab === 'futbol') {
        paintFutbolScreen(container || document.getElementById('hub-dynamic-content'));
      }
    });
  }

  function buildCrestHtml(logoUrl, shortName, teamName) {
    var fallbackCode = esc(String(shortName || teamName || '?').slice(0, 3).toUpperCase());
    if (logoUrl) {
      return '<img class="tv-fut-crest" src="' + esc(logoUrl) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\';if(this.nextElementSibling)this.nextElementSibling.style.display=\'inline-flex\';" />' +
        '<span class="tv-fut-crest-fallback" style="display:none;">' + fallbackCode + '</span>';
    }
    return '<span class="tv-fut-crest-fallback">' + fallbackCode + '</span>';
  }

  function formatMatchStatusLabel(m) {
    if (m.statusState === 'live') {
      return '● ' + (m.statusLabel || futText('liveNow', 'EN DIRECTO'));
    }
    if (m.statusState === 'finished') {
      return m.statusLabel || 'FIN';
    }
    return m.kickoffTime || m.statusLabel || '--:--';
  }

  function formatScoreDisplay(m) {
    var hsRaw = m.homeScore != null ? String(m.homeScore).replace(/^\s+|\s+$/g, '') : '';
    var asRaw = m.awayScore != null ? String(m.awayScore).replace(/^\s+|\s+$/g, '') : '';
    var hsInvalid = !hsRaw || hsRaw === '-' || hsRaw === '—' || hsRaw === '–';
    var asInvalid = !asRaw || asRaw === '-' || asRaw === '—' || asRaw === '–';
    if (m.statusState === 'upcoming' || (hsInvalid && asInvalid)) {
      return 'vs';
    }
    var hs = hsInvalid ? '0' : hsRaw;
    var as = asInvalid ? '0' : asRaw;
    return hs + ' - ' + as;
  }

  function getFilteredAndGroupedMatches() {
    var qNorm = normalizeStr(futState.searchQuery);
    var liveCount = 0;
    var upcomingCount = 0;
    var filtered = [];
    var i, m;

    for (i = 0; i < futState.matches.length; i++) {
      m = futState.matches[i];
      if (!m) continue;
      if (m.statusState === 'live') liveCount++;
      else if (m.statusState === 'upcoming') upcomingCount++;

      if (futState.statusTab === 'live' && m.statusState !== 'live') continue;
      if (futState.statusTab === 'upcoming' && m.statusState !== 'upcoming') continue;
      if (!matchesSearchTerm(m, qNorm)) continue;
      filtered.push(m);
    }

    var groupMap = {};
    var groupOrder = [];
    for (i = 0; i < filtered.length; i++) {
      m = filtered[i];
      var gName = m.groupTitle || m.leagueName || 'Fútbol';
      if (!groupMap[gName]) {
        groupMap[gName] = {
          title: gName,
          flagUrl: m.regionFlagUrl || m.leagueLogoUrl || '',
          items: []
        };
        groupOrder.push(gName);
      }
      groupMap[gName].items.push(m);
    }

    var groups = [];
    for (i = 0; i < groupOrder.length; i++) {
      var grp = groupMap[groupOrder[i]];
      grp.items.sort(function (a, b) {
        function stRank(x) { return x.statusState === 'live' ? 0 : (x.statusState === 'upcoming' ? 1 : 2); }
        var ra = stRank(a);
        var rb = stRank(b);
        if (ra !== rb) return ra - rb;
        return (a.kickoffMs || 0) - (b.kickoffMs || 0);
      });
      groups.push(grp);
    }

    groups.sort(function (ga, gb) {
      return getGroupPriorityRank(ga.title, ga.items) - getGroupPriorityRank(gb.title, gb.items);
    });

    return {
      liveCount: liveCount,
      upcomingCount: upcomingCount,
      totalCount: futState.matches.length,
      groups: groups
    };
  }

  function paintFutbolScreen(container) {
    if (!container) return;
    var focusId = '';
    var focusAttrKey = '';
    var restoreCursor = false;
    var cursorPos = 0;
    try {
      var ae = document.activeElement;
      if (ae && container.contains(ae)) {
        focusId = ae.id || '';
        focusAttrKey = ae.getAttribute ? (ae.getAttribute('data-fut-focus') || '') : '';
        if (focusId === 'tv-fut-search-input') {
          restoreCursor = true;
          cursorPos = ae.selectionStart || 0;
        }
      }
    } catch (e) {}

    var summary = getFilteredAndGroupedMatches();
    var dateInfo = getDateInfoForOffset(futState.dayOffset);

    var scopes = [
      { id: '', label: futText('futScopeAll', 'Todo') },
      { id: 'laliga', label: futText('futScopeLaliga', 'LaLiga') },
      { id: 'champions', label: futText('futScopeChampions', 'Champions') },
      { id: 'barca_madrid', label: futText('futScopeBarcaMadrid', 'Barça y Madrid') },
      { id: 'espana', label: futText('futScopeSpain', 'Selección') }
    ];

    var toolbar = document.createElement('div');
    toolbar.className = 'tv-fut-toolbar';

    var scopeHtml = '';
    for (var sc = 0; sc < scopes.length; sc++) {
      var sp = scopes[sc];
      scopeHtml +=
        '<button type="button" class="tv-fut-scope-pill' + (futState.calendarScope === sp.id ? ' active' : '') +
        '" data-fut-scope="' + esc(sp.id) + '" data-fut-focus="scope:' + esc(sp.id || 'all') + '" tabindex="0">' +
        esc(sp.label) + '</button>';
    }

    toolbar.innerHTML =
      '<div class="tv-fut-top-controls">' +
      '<div class="tv-fut-tabs">' +
      '<button type="button" class="tv-fut-tab-btn' + (futState.statusTab === 'all' ? ' active' : '') + '" data-fut-status="all" data-fut-focus="status:all" tabindex="0">' +
      esc(futText('futAllTab', 'Todos') + ' (' + summary.totalCount + ')') + '</button>' +
      '<button type="button" class="tv-fut-tab-btn' + (futState.statusTab === 'live' ? ' active' : '') + '" data-fut-status="live" data-fut-focus="status:live" tabindex="0">' +
      esc(futText('futLiveTab', 'En vivo') + ' (' + summary.liveCount + ')') + '</button>' +
      '<button type="button" class="tv-fut-tab-btn' + (futState.statusTab === 'upcoming' ? ' active' : '') + '" data-fut-status="upcoming" data-fut-focus="status:upcoming" tabindex="0">' +
      esc(futText('futUpcomingTab', 'Próximos') + ' (' + summary.upcomingCount + ')') + '</button>' +
      '</div>' +
      '<div class="tv-fut-day-nav">' +
      '<button type="button" class="tv-fut-day-btn" id="btn-fut-prev-day" data-fut-focus="day:prev" tabindex="0">‹</button>' +
      '<button type="button" class="tv-fut-day-label" id="btn-fut-today" data-fut-focus="day:today" tabindex="0">' + esc(dateInfo.label) + '</button>' +
      '<button type="button" class="tv-fut-day-btn" id="btn-fut-next-day" data-fut-focus="day:next" tabindex="0">›</button>' +
      '<button type="button" class="tv-fut-dial54-btn" id="btn-fut-dial54-shortcut" data-fut-focus="dial54" tabindex="0">▶ Movistar LaLiga · DIAL 54</button>' +
      '</div>' +
      '</div>' +
      '<div class="tv-fut-scope-row">' + scopeHtml + '</div>';

    container.innerHTML = '';
    container.appendChild(toolbar);

    var resultsBox = document.createElement('div');
    resultsBox.id = 'tv-fut-results-box';

    if (futState.loading && !futState.matches.length) {
      resultsBox.innerHTML =
        '<div class="hub-loading-state"><div class="tv-spinner"></div><div>' +
        esc(futText('futLoading', 'Cargando partidos, horarios y señales oficiales...')) + '</div></div>';
      container.appendChild(resultsBox);
    } else if (!summary.groups.length) {
      resultsBox.innerHTML =
        '<div class="hub-loading-state">' +
        '<div>' + esc(futText('futEmpty', 'No hay partidos que coincidan con este filtro o fecha.')) + '</div>' +
        '<div style="display:flex;gap:12px;margin-top:14px;flex-wrap:wrap;justify-content:center;">' +
        '<button type="button" class="tv-btn-primary" id="btn-fut-empty-dial54" tabindex="0">Movistar LaLiga TV · DIAL 54</button>' +
        '<button type="button" class="tv-btn" id="btn-fut-empty-reset" tabindex="0">' + esc(futText('futAllTab', 'Ver todos')) + '</button>' +
        '</div></div>';
      container.appendChild(resultsBox);
      var dial54EmptyBtn = document.getElementById('btn-fut-empty-dial54');
      if (dial54EmptyBtn) {
        dial54EmptyBtn.onclick = function () {
          var allTdt = (typeof catalogData !== 'undefined' && catalogData && Array.isArray(catalogData.tdt)) ? catalogData.tdt : [];
          var dial54 = null;
          for (var di = 0; di < allTdt.length; di++) {
            if (allTdt[di] && (allTdt[di].id === 'mplus-laliga' || allTdt[di].dial === 54)) {
              dial54 = allTdt[di];
              break;
            }
          }
          if (dial54 && typeof playTdtChannelOnTv === 'function') {
            if (typeof unlockAudio === 'function') unlockAudio();
            playTdtChannelOnTv(dial54, 0, false);
          } else if (typeof selectHubTabProgrammatic === 'function') {
            selectHubTabProgrammatic('tdt');
          }
        };
      }
      var resetEmptyBtn = document.getElementById('btn-fut-empty-reset');
      if (resetEmptyBtn) {
        resetEmptyBtn.onclick = function () {
          futState.searchQuery = '';
          futState.statusTab = 'all';
          futState.dayOffset = 0;
          futState.calendarScope = '';
          fetchBoardForState(container, false);
        };
      }
    } else {
      for (var g = 0; g < summary.groups.length; g++) {
        var group = summary.groups[g];
        var gDiv = document.createElement('div');
        gDiv.className = 'tv-fut-group';

        var gHead = document.createElement('div');
        gHead.className = 'tv-fut-group-head';
        gHead.innerHTML =
          '<div class="tv-fut-group-left">' +
          (group.flagUrl ? '<img class="tv-fut-flag" src="' + esc(group.flagUrl) + '" alt="" referrerpolicy="no-referrer" />' : '') +
          '<div class="tv-fut-group-title">' + esc(group.title) + '</div>' +
          '</div>' +
          '<div class="tv-fut-group-count">' + esc(String(group.items.length)) + '</div>';
        gDiv.appendChild(gHead);

        var grid = document.createElement('div');
        grid.className = 'tv-fut-grid';

        for (var j = 0; j < group.items.length; j++) {
          (function (matchItem) {
            var mKey = String(matchItem.id || (matchItem.homeTeam + '-' + matchItem.awayTeam));
            var wrap = document.createElement('div');
            wrap.className = 'tv-fut-card-wrap';

            var card = document.createElement('div');
            var cardCls = 'tv-fut-card';
            if (matchItem.statusState === 'live') cardCls += ' is-live';
            else if (isBarcaMadridMatch(matchItem)) cardCls += ' is-highlight';
            card.className = cardCls;

            var stCls = 'tv-fut-status-pill';
            if (matchItem.statusState === 'live') stCls += ' live';
            else if (matchItem.statusState === 'finished') stCls += ' finished';

            var broadcasterHtml = '';
            if (matchItem.spanishBroadcaster && matchItem.spanishBroadcaster.name) {
              broadcasterHtml = '<div class="tv-fut-broadcaster">' + esc(matchItem.spanishBroadcaster.name) + '</div>';
            }

            var topHtml =
              '<div class="tv-fut-card-top">' +
              '<div class="' + stCls + '">' + esc(formatMatchStatusLabel(matchItem)) + '</div>' +
              broadcasterHtml +
              '</div>';

            var teamsHtml =
              '<div class="tv-fut-teams-row">' +
              '<div class="tv-fut-side">' +
              buildCrestHtml(matchItem.homeLogo, matchItem.homeShort, matchItem.homeTeam) +
              '<div class="tv-fut-team-name">' + esc(matchItem.homeTeam || '') + '</div>' +
              '</div>' +
              '<div class="tv-fut-score-box">' + esc(formatScoreDisplay(matchItem)) + '</div>' +
              '<div class="tv-fut-side away">' +
              '<div class="tv-fut-team-name">' + esc(matchItem.awayTeam || '') + '</div>' +
              buildCrestHtml(matchItem.awayLogo, matchItem.awayShort, matchItem.awayTeam) +
              '</div>' +
              '</div>';

            card.innerHTML = topHtml + teamsHtml;

            var actions = document.createElement('div');
            actions.className = 'tv-fut-actions';

            var sigCount = Array.isArray(matchItem.channels) ? matchItem.channels.length : 0;

            if (sigCount > 0) {
              var watchBtn = document.createElement('button');
              watchBtn.type = 'button';
              watchBtn.className = 'tv-fut-act-btn primary';
              watchBtn.tabIndex = 0;
              watchBtn.setAttribute('data-fut-focus', 'watch:' + mKey);
              watchBtn.textContent = futText('futWatchBtn', 'Ver');
              watchBtn.onclick = function () {
                if (typeof lastHubFocusedEl !== 'undefined') lastHubFocusedEl = watchBtn;
                playMatchSignalAt(matchItem, 0);
              };
              actions.appendChild(watchBtn);

              var sigBtn = document.createElement('button');
              sigBtn.type = 'button';
              sigBtn.className = 'tv-fut-act-btn';
              sigBtn.tabIndex = 0;
              sigBtn.setAttribute('data-fut-focus', 'signals:' + mKey);
              sigBtn.textContent = futText('futSignalsBtn', 'Señales') + ' (' + sigCount + ')';
              sigBtn.onclick = function () {
                if (typeof lastHubFocusedEl !== 'undefined') lastHubFocusedEl = sigBtn;
                window.openTvMatchModal(matchItem, 'signals');
              };
              actions.appendChild(sigBtn);
            }

            var detBtn = document.createElement('button');
            detBtn.type = 'button';
            detBtn.className = 'tv-fut-act-btn';
            detBtn.tabIndex = 0;
            detBtn.setAttribute('data-fut-focus', 'details:' + mKey);
            detBtn.textContent = futText('futDetailsBtn', 'Detalles');
            detBtn.onclick = function () {
              if (typeof lastHubFocusedEl !== 'undefined') lastHubFocusedEl = detBtn;
              window.openTvMatchModal(matchItem, 'stats');
            };
            actions.appendChild(detBtn);

            if (sigCount > 0 && typeof window.addMatchToTvMulti === 'function') {
              var inMulti = typeof window.isMatchInTvMulti === 'function' && window.isMatchInTvMulti(matchItem);
              var multiBtn = document.createElement('button');
              multiBtn.type = 'button';
              multiBtn.className = 'tv-fut-act-btn' + (inMulti ? ' in-multi' : '');
              multiBtn.tabIndex = 0;
              multiBtn.setAttribute('data-fut-focus', 'multi:' + mKey);
              multiBtn.textContent = inMulti ? futText('futInMultiBtn', '✓ Multi') : futText('futMultiBtn', '+ Multi');
              multiBtn.onclick = function () {
                var nowIn = window.addMatchToTvMulti(matchItem);
                multiBtn.className = 'tv-fut-act-btn' + (nowIn ? ' in-multi' : '');
                multiBtn.textContent = nowIn ? futText('futInMultiBtn', '✓ Multi') : futText('futMultiBtn', '+ Multi');
              };
              actions.appendChild(multiBtn);
            }

            card.appendChild(actions);
            wrap.appendChild(card);
            grid.appendChild(wrap);
          })(group.items[j]);
        }
        gDiv.appendChild(grid);
        resultsBox.appendChild(gDiv);
      }
      container.appendChild(resultsBox);
    }

    // Bind toolbar controls cleanly
    var tabBtns = toolbar.querySelectorAll('[data-fut-status]');
    for (var tb = 0; tb < tabBtns.length; tb++) {
      (function (btn) {
        btn.onclick = function () {
          futState.statusTab = btn.getAttribute('data-fut-status') || 'all';
          paintFutbolScreen(container);
        };
      })(tabBtns[tb]);
    }

    var scopeBtns = toolbar.querySelectorAll('[data-fut-scope]');
    for (var sb = 0; sb < scopeBtns.length; sb++) {
      (function (btn) {
        btn.onclick = function () {
          var nextScope = btn.getAttribute('data-fut-scope') || '';
          futState.calendarScope = nextScope;
          if (nextScope) futState.statusTab = 'all';
          fetchBoardForState(container, false);
        };
      })(scopeBtns[sb]);
    }

    var prevBtn = document.getElementById('btn-fut-prev-day');
    var todayBtn = document.getElementById('btn-fut-today');
    var nextBtn = document.getElementById('btn-fut-next-day');
    if (prevBtn) {
      prevBtn.onclick = function () {
        if (futState.dayOffset > -30) {
          futState.dayOffset -= 1;
          futState.statusTab = 'all';
          fetchBoardForState(container, false);
        }
      };
    }
    if (todayBtn) {
      todayBtn.onclick = function () {
        if (futState.dayOffset !== 0) {
          futState.dayOffset = 0;
          fetchBoardForState(container, true);
        } else {
          fetchBoardForState(container, true);
        }
      };
    }
    if (nextBtn) {
      nextBtn.onclick = function () {
        if (futState.dayOffset < 365) {
          futState.dayOffset += 1;
          futState.statusTab = 'all';
          fetchBoardForState(container, false);
        }
      };
    }

    var dial54Shortcut = document.getElementById('btn-fut-dial54-shortcut');
    if (dial54Shortcut) {
      dial54Shortcut.onclick = function () {
        var allTdt = (typeof catalogData !== 'undefined' && catalogData && Array.isArray(catalogData.tdt)) ? catalogData.tdt : [];
        var dial54 = null;
        for (var di = 0; di < allTdt.length; di++) {
          if (allTdt[di] && (allTdt[di].id === 'mplus-laliga' || allTdt[di].dial === 54)) {
            dial54 = allTdt[di];
            break;
          }
        }
        if (dial54 && typeof playTdtChannelOnTv === 'function') {
          if (typeof unlockAudio === 'function') unlockAudio();
          playTdtChannelOnTv(dial54, 0, false);
        } else if (typeof selectHubTabProgrammatic === 'function') {
          selectHubTabProgrammatic('tdt', 'es_sports');
        }
      };
    }

    var sForm = document.getElementById('tv-fut-search-form');
    var sInput = document.getElementById('tv-fut-search-input');
    var sClear = document.getElementById('btn-fut-clear-search');
    if (sForm && sInput) {
      sInput.oninput = function () {
        futState.searchQuery = sInput.value || '';
        if (futState.searchDebounce) clearTimeout(futState.searchDebounce);
        futState.searchDebounce = setTimeout(function () {
          paintFutbolScreen(container);
        }, 160);
      };
      sForm.onsubmit = function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        futState.searchQuery = sInput.value || '';
        paintFutbolScreen(container);
        return false;
      };
    }
    if (sClear) {
      sClear.onclick = function () {
        futState.searchQuery = '';
        paintFutbolScreen(container);
      };
    }

    if (restoreCursor) {
      var nextInput = document.getElementById('tv-fut-search-input');
      if (nextInput && nextInput.focus) {
        try {
          nextInput.focus();
          nextInput.setSelectionRange(cursorPos, cursorPos);
        } catch (err2) {}
      }
    } else if (focusAttrKey) {
      var targetEl = container.querySelector('[data-fut-focus="' + focusAttrKey.replace(/"/g, '') + '"]');
      if (targetEl && targetEl.focus) {
        try { targetEl.focus(); } catch (err3) {}
      }
    }
  }

  function inferLangTag(ch) {
    var raw = String((ch.lang || '') + ' ' + (ch.label || '')).toUpperCase();
    if (/\b(ES|SPA|CASTELLANO|MOVISTAR|DAZN|M\+|LA\s?1|TELEDEPORTE|GOL|TUDN|ESPN DEPORTES|DIRECTV)\b/.test(raw)) return 'ES';
    if (/\b(EN|ENG|UK|SKY|TNT|BT|NBC|USA|PEACOCK|CBS|PARAMOUNT|PREMIER|BEIN EN)\b/.test(raw)) return 'EN';
    if (/\b(ZH|CHN|CN|HK|TW|CCTV|NOW|BEIN HK|ELTA|MGTV|IQ|SPORTZFY|RBTV)\b/.test(raw)) return 'ZH';
    return 'OTHER';
  }

  function fetchMatchDetailsIfNeeded(m) {
    if (!m) return;
    var key = String(m.id || m.eventId || ((m.homeTeam || '') + '-' + (m.awayTeam || '')));
    var cached = futState.detailsCache[key];
    if (cached && (Date.now() - cached.at < DETAILS_TTL_MS)) {
      paintMatchModalBody();
      return;
    }
    futState.detailsLoadingKey = key;
    var seq = ++futState.detailsSeq;
    var dateInfo = getDateInfoForOffset(futState.dayOffset);
    var q =
      'eventId=' + encodeURIComponent(m.eventId || '') +
      '&fotmobMatchId=' + encodeURIComponent(m.fotmobMatchId || '') +
      '&leagueSlug=' + encodeURIComponent(m.leagueSlug || '') +
      '&homeTeam=' + encodeURIComponent(m.homeTeam || '') +
      '&awayTeam=' + encodeURIComponent(m.awayTeam || '') +
      '&date=' + encodeURIComponent(dateInfo.dateKey);

    xhrJson('GET', '/api/sports/match-details?' + q, null, function (err, data) {
      if (seq !== futState.detailsSeq) return;
      futState.detailsLoadingKey = '';
      if (!err && data && data.success && data.details) {
        futState.detailsCache[key] = { at: Date.now(), details: data.details };
      } else {
        futState.detailsCache[key] = { at: Date.now(), details: null };
      }
      if (futState.modalMatch && futState.modalTab === 'stats') {
        paintMatchModalBody();
      }
    });
  }

  function renderLineupColumn(lineupObj, fallbackTeam) {
    if (!lineupObj || (!Array.isArray(lineupObj.starters) && !Array.isArray(lineupObj.substitutes))) {
      return '<div class="mm-lineup-col"><div class="mm-detail-heading">' + esc(fallbackTeam || '') + '</div>' +
        '<div style="color:#A1A1AA;font-size:15px;">' + esc(futText('futNoDetails', 'Sin alineación confirmada.')) + '</div></div>';
    }
    var rows = '';
    var starters = Array.isArray(lineupObj.starters) ? lineupObj.starters : [];
    for (var i = 0; i < starters.length; i++) {
      var p = starters[i];
      if (!p) continue;
      var badges = '';
      if (p.goals) badges += ' ⚽' + (p.goals > 1 ? p.goals : '');
      if (p.yellowCard) badges += ' 🟨';
      if (p.redCard) badges += ' 🟥';
      if (p.rating) badges += ' · ★ ' + esc(p.rating);
      rows +=
        '<div class="mm-player-row">' +
        '<strong>' + esc(p.jersey ? '#' + p.jersey : (i + 1)) + '</strong> · ' +
        esc(p.name || p.shortName || '') +
        (p.position ? ' <span style="color:#A1A1AA;">(' + esc(p.position) + ')</span>' : '') +
        badges +
        '</div>';
    }
    return '<div class="mm-lineup-col">' +
      '<div class="mm-detail-heading">' + esc((lineupObj.teamName || fallbackTeam || '') + (lineupObj.formation ? ' · ' + lineupObj.formation : '')) + '</div>' +
      (lineupObj.coach ? '<div style="color:#A78BFA;font-size:14px;font-weight:700;margin-bottom:8px;">' + esc(futText('futCoach', 'Entrenador') + ': ' + lineupObj.coach) + '</div>' : '') +
      rows +
      '</div>';
  }

  function paintMatchModalBody() {
    var m = futState.modalMatch;
    var body = document.getElementById('mm-body');
    if (!m || !body) return;

    var tabSigBtn = document.getElementById('btn-mm-tab-signals');
    var tabDetBtn = document.getElementById('btn-mm-tab-details');
    if (tabSigBtn) {
      tabSigBtn.className = 'series-pill-btn' + (futState.modalTab === 'signals' ? ' active' : '');
      tabSigBtn.textContent = futText('futSignalsTab', 'Señales en Directo') + ' (' + (Array.isArray(m.channels) ? m.channels.length : 0) + ')';
    }
    if (tabDetBtn) {
      tabDetBtn.className = 'series-pill-btn' + (futState.modalTab === 'stats' ? ' active' : '');
      tabDetBtn.textContent = futText('futDetailsTab', 'Detalles y Alineaciones');
    }

    var multiModalBtn = document.getElementById('btn-mm-add-multi');
    if (multiModalBtn) {
      var hasSig = Array.isArray(m.channels) && m.channels.length > 0;
      multiModalBtn.style.display = hasSig && typeof window.addMatchToTvMulti === 'function' ? 'inline-flex' : 'none';
      var isMultiNow = typeof window.isMatchInTvMulti === 'function' && window.isMatchInTvMulti(m);
      multiModalBtn.textContent = isMultiNow ? futText('futInMultiBtn', '✓ Multi') : futText('futMultiBtn', '+ Multi');
    }

    var watchLiveBtn = document.getElementById('btn-mm-watch-live');
    if (watchLiveBtn) {
      watchLiveBtn.style.display = (Array.isArray(m.channels) && m.channels.length > 0) ? 'inline-flex' : 'none';
      watchLiveBtn.textContent = futText('futWatchBtn', 'Ver en Directo');
    }

    if (futState.modalTab === 'signals') {
      var allTracks = Array.isArray(m.channels) ? m.channels : [];
      if (!allTracks.length) {
        body.innerHTML = '<div class="mm-detail-panel" style="color:#A1A1AA;font-size:17px;">' + esc(futText('futNoSignals', 'Sin señales emitidas todavía para este partido.')) + '</div>';
        return;
      }

      var filters = [
        { id: 'ALL', label: futText('futAllLangs', 'Todas') + ' (' + allTracks.length + ')' },
        { id: 'ES', label: 'ES' },
        { id: 'EN', label: 'EN' },
        { id: 'ZH', label: 'ZH / HK' }
      ];

      var html = '<div class="tv-chips-row">';
      for (var f = 0; f < filters.length; f++) {
        var fl = filters[f];
        html += '<button type="button" class="tv-chip-btn' + (futState.modalLangFilter === fl.id ? ' active' : '') + '" data-mm-lang="' + fl.id + '" tabindex="0">' + esc(fl.label) + '</button>';
      }
      html += '</div><div class="mm-signals-grid" id="mm-signals-grid"></div>';
      body.innerHTML = html;

      var langBtns = body.querySelectorAll('[data-mm-lang]');
      for (var lb = 0; lb < langBtns.length; lb++) {
        (function (btn) {
          btn.onclick = function () {
            futState.modalLangFilter = btn.getAttribute('data-mm-lang') || 'ALL';
            paintMatchModalBody();
          };
        })(langBtns[lb]);
      }

      var sigGrid = document.getElementById('mm-signals-grid');
      if (sigGrid) {
        var shown = 0;
        for (var idx = 0; idx < allTracks.length; idx++) {
          var tr = allTracks[idx];
          if (!tr) continue;
          if (futState.modalLangFilter !== 'ALL' && inferLangTag(tr) !== futState.modalLangFilter) continue;
          shown++;
          (function (trackItem, realIdx) {
            var wrap = document.createElement('div');
            wrap.className = 'mm-signal-wrap';
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'mm-signal-btn';
            btn.tabIndex = 0;
            btn.innerHTML =
              '<span class="mm-signal-label">' + esc(trackItem.label || ('Señal ' + (realIdx + 1))) + '</span>' +
              '<span class="mm-signal-meta">' + esc((trackItem.lang || 'LIVE') + ' · ' + (trackItem.quality || 'HD')) + '</span>';
            btn.onclick = function () {
              playMatchSignalAt(m, realIdx);
            };
            wrap.appendChild(btn);
            sigGrid.appendChild(wrap);
          })(tr, idx);
        }
        if (shown === 0) {
          sigGrid.innerHTML = '<div style="padding:12px;color:#A1A1AA;font-size:16px;">' + esc(futText('futEmpty', 'Sin señales en este idioma. Prueba "Todas".')) + '</div>';
        }
      }
      return;
    }

    // Details & Lineups Tab
    var key = String(m.id || m.eventId || ((m.homeTeam || '') + '-' + (m.awayTeam || '')));
    if (futState.detailsLoadingKey === key) {
      body.innerHTML = '<div class="hub-loading-state"><div class="tv-spinner"></div><div>' + esc(futText('futLoadingDetails', 'Cargando estadísticas, eventos y alineaciones...')) + '</div></div>';
      return;
    }
    var cachedEntry = futState.detailsCache[key];
    var det = cachedEntry ? cachedEntry.details : null;
    if (!det) {
      body.innerHTML = '<div class="mm-detail-panel" style="color:#A1A1AA;font-size:17px;">' + esc(futText('futNoDetails', 'Detalles oficiales aún no disponibles para este partido.')) + '</div>';
      return;
    }

    var outHtml = '';
    if (det.venue || det.referee || det.attendance) {
      outHtml += '<div class="mm-detail-panel" style="font-size:15px;color:#D4D4D8;">';
      if (det.venue) outHtml += '<div><strong>Estadio:</strong> ' + esc(det.venue) + '</div>';
      if (det.referee) outHtml += '<div><strong>Árbitro:</strong> ' + esc(det.referee) + '</div>';
      if (det.attendance) outHtml += '<div><strong>Asistencia:</strong> ' + esc(det.attendance) + '</div>';
      outHtml += '</div>';
    }

    if (Array.isArray(det.events) && det.events.length > 0) {
      outHtml += '<div class="mm-detail-panel"><div class="mm-detail-heading">' + esc(futText('futEventsTitle', 'Eventos y Goles')) + '</div>';
      for (var ei = 0; ei < det.events.length; ei++) {
        var ev = det.events[ei];
        if (!ev) continue;
        outHtml +=
          '<div class="mm-event-row">' +
          '<div class="mm-event-min">' + esc(ev.clock || '') + '</div>' +
          '<div style="flex:1;"><strong>' + esc(ev.typeLabel || ev.type || '') + '</strong> · ' + esc(ev.playerName || '') +
          (ev.assistOrSubName ? ' <span style="color:#A1A1AA;">(' + esc(ev.assistOrSubName) + ')</span>' : '') + '</div>' +
          '</div>';
      }
      outHtml += '</div>';
    }

    if (Array.isArray(det.stats) && det.stats.length > 0) {
      outHtml += '<div class="mm-detail-panel"><div class="mm-detail-heading">' + esc(futText('futStatsTitle', 'Estadísticas del Partido')) + '</div>';
      for (var si = 0; si < det.stats.length; si++) {
        var st = det.stats[si];
        if (!st) continue;
        var hp = typeof st.homePct === 'number' ? Math.max(0, Math.min(100, st.homePct)) : 50;
        var ap = typeof st.awayPct === 'number' ? Math.max(0, Math.min(100, st.awayPct)) : (100 - hp);
        outHtml +=
          '<div class="mm-stat-row">' +
          '<div class="mm-stat-labels"><span>' + esc(st.homeValue) + '</span><span>' + esc(st.label) + '</span><span>' + esc(st.awayValue) + '</span></div>' +
          '<div class="mm-stat-bar">' +
          '<div style="width:' + hp + '%;background:#9146FF;"></div>' +
          '<div style="width:' + ap + '%;background:#10B981;"></div>' +
          '</div></div>';
      }
      outHtml += '</div>';
    }

    if (det.homeLineup || det.awayLineup) {
      outHtml +=
        '<div class="mm-detail-panel">' +
        '<div class="mm-detail-heading">' + esc(futText('futLineupsTitle', 'Alineaciones')) + '</div>' +
        '<div class="mm-lineups-cols">' +
        renderLineupColumn(det.homeLineup, m.homeTeam) +
        renderLineupColumn(det.awayLineup, m.awayTeam) +
        '</div></div>';
    }

    if (!outHtml) {
      outHtml = '<div class="mm-detail-panel" style="color:#A1A1AA;font-size:17px;">' + esc(futText('futNoDetails', 'Detalles oficiales aún no disponibles para este partido.')) + '</div>';
    }
    body.innerHTML = outHtml;
  }

  window.openTvMatchModal = function (m, defaultTab) {
    if (!m || typeof matchModal === 'undefined' || !matchModal) return;
    futState.modalMatch = m;
    futState.modalTab = defaultTab === 'stats' ? 'stats' : ((Array.isArray(m.channels) && m.channels.length) ? 'signals' : 'stats');
    futState.modalLangFilter = 'ALL';

    var leagueEl = document.getElementById('mm-league');
    if (leagueEl) {
      leagueEl.textContent = (m.groupTitle || m.leagueName || 'FÚTBOL EN DIRECTO') + ' · ' + formatMatchStatusLabel(m);
    }

    var scoreBoardEl = document.getElementById('mm-scoreboard');
    if (scoreBoardEl) {
      scoreBoardEl.innerHTML =
        (m.homeLogo ? '<img src="' + esc(m.homeLogo) + '" alt="" referrerpolicy="no-referrer" />' : '') +
        '<span>' + esc(m.homeTeam || '') + '</span>' +
        '<span style="margin:0 16px;color:#34D399;">' + esc(formatScoreDisplay(m)) + '</span>' +
        (m.awayLogo ? '<img src="' + esc(m.awayLogo) + '" alt="" referrerpolicy="no-referrer" />' : '') +
        '<span>' + esc(m.awayTeam || '') + '</span>';
    }

    var closeBtn = document.getElementById('btn-close-match-modal');
    if (closeBtn) {
      closeBtn.textContent = futText('smBack', 'Volver');
      closeBtn.onclick = window.closeTvMatchModal;
    }

    var watchBtn = document.getElementById('btn-mm-watch-live');
    if (watchBtn) {
      watchBtn.onclick = function () {
        playMatchSignalAt(futState.modalMatch, 0);
      };
    }

    var multiBtn = document.getElementById('btn-mm-add-multi');
    if (multiBtn) {
      multiBtn.onclick = function () {
        if (!futState.modalMatch || typeof window.addMatchToTvMulti !== 'function') return;
        window.addMatchToTvMulti(futState.modalMatch);
        paintMatchModalBody();
      };
    }

    var tabSigBtn = document.getElementById('btn-mm-tab-signals');
    var tabDetBtn = document.getElementById('btn-mm-tab-details');
    if (tabSigBtn) {
      tabSigBtn.onclick = function () {
        futState.modalTab = 'signals';
        paintMatchModalBody();
      };
    }
    if (tabDetBtn) {
      tabDetBtn.onclick = function () {
        futState.modalTab = 'stats';
        paintMatchModalBody();
        fetchMatchDetailsIfNeeded(futState.modalMatch);
      };
    }

    matchModal.style.display = 'block';
    paintMatchModalBody();
    if (futState.modalTab === 'stats') {
      fetchMatchDetailsIfNeeded(m);
    }
    setTimeout(function () {
      var firstFocus = (Array.isArray(m.channels) && m.channels.length && watchBtn) ? watchBtn : closeBtn;
      if (firstFocus && firstFocus.focus) {
        try { firstFocus.focus(); } catch (e) {}
      }
    }, 30);
  };

  window.closeTvMatchModal = function () {
    if (typeof matchModal !== 'undefined' && matchModal) {
      matchModal.style.display = 'none';
    }
    if (typeof lastHubFocusedEl !== 'undefined' && lastHubFocusedEl && lastHubFocusedEl.focus) {
      try { lastHubFocusedEl.focus(); } catch (e) {}
    }
  };

  window.getTvFutbolCachedMatches = function () {
    return futState.matches.slice(0);
  };

  window.renderTvFutbolInto = function (container) {
    if (!container) return;
    fetchBoardForState(container, false);
  };
})();
