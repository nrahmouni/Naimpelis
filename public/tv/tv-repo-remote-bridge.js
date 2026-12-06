// ===================================================================
// SAMSUNG TIZEN, GOOGLE TV & WEB REMOTE BRIDGE FOR REPO GAMES (ES5)
// ===================================================================
(function () {
  if (window.__riffanRepoRemoteBridgeMounted) return;
  window.__riffanRepoRemoteBridgeMounted = true;

  var KEY_NAMES = {
    37: 'ArrowLeft',
    38: 'ArrowUp',
    39: 'ArrowRight',
    40: 'ArrowDown',
    13: 'Enter',
    32: ' ',
    27: 'Escape',
    8: 'Backspace',
    10009: 'Escape'
  };

  function focusPlayableSurface() {
    try {
      window.focus();
      var canvas = document.querySelector('canvas');
      if (canvas) {
        if (!canvas.getAttribute('tabindex')) canvas.setAttribute('tabindex', '0');
        canvas.focus();
      } else if (document.body) {
        if (!document.body.getAttribute('tabindex')) document.body.setAttribute('tabindex', '0');
        document.body.focus();
      }
    } catch (e) {}
  }

  function dispatchSyntheticKey(typeName, keyCode) {
    try {
      var keyStr = KEY_NAMES[keyCode] || '';
      var ev = document.createEvent('Event');
      ev.initEvent(typeName, true, true);
      try { ev.keyCode = keyCode; } catch (e1) {}
      try { ev.which = keyCode; } catch (e2) {}
      try { ev.key = keyStr; } catch (e3) {}
      try { ev.code = keyStr === ' ' ? 'Space' : keyStr; } catch (e4) {}
      document.dispatchEvent(ev);
      window.dispatchEvent(ev);
      if (document.activeElement && document.activeElement !== document.body) {
        document.activeElement.dispatchEvent(ev);
      }
    } catch (err) {}
  }

  function triggerPrimaryTapOrClick() {
    try {
      var canvas = document.querySelector('canvas');
      var target = canvas || document.querySelector('.restart-button, .retry-button, button, a.btn');
      if (!target) target = document.body;
      var rect = target.getBoundingClientRect();
      var cx = Math.round(rect.left + rect.width / 2);
      var cy = Math.round(rect.top + rect.height / 2);
      var mDown = new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: cx, clientY: cy });
      var mUp = new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: cx, clientY: cy });
      var mClick = new MouseEvent('click', { bubbles: true, cancelable: true, clientX: cx, clientY: cy });
      target.dispatchEvent(mDown);
      target.dispatchEvent(mUp);
      target.dispatchEvent(mClick);
      var startBtn = document.querySelector('.restart-button, .retry-button, #start, .start-btn');
      if (startBtn && startBtn !== target && typeof startBtn.click === 'function') {
        startBtn.click();
      }
    } catch (err) {}
  }

  function notifyParentExit() {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'RIFFAN_TV_EXIT_GAME' }, '*');
      }
    } catch (e) {}
  }

  function processRemoteAction(keyCode, typeName) {
    if (keyCode === 10009 || keyCode === 461 || keyCode === 27) {
      if (typeName === 'keydown') notifyParentExit();
      return;
    }

    focusPlayableSurface();

    // Samsung Tizen OK/Enter (13) & MediaPlayPause (10252/415) -> trigger Space + canvas click + Enter
    if (keyCode === 13 || keyCode === 10252 || keyCode === 415) {
      dispatchSyntheticKey(typeName, 32);
      dispatchSyntheticKey(typeName, 13);
      if (typeName === 'keydown') {
        triggerPrimaryTapOrClick();
      }
      return;
    }

    dispatchSyntheticKey(typeName, keyCode);
  }

  window.addEventListener('message', function (ev) {
    var msg = ev && ev.data;
    if (!msg || msg.type !== 'RIFFAN_TV_KEY') return;
    var code = Number(msg.keyCode || 0);
    var evType = msg.eventType === 'keyup' ? 'keyup' : 'keydown';
    if (code > 0) processRemoteAction(code, evType);
  });

  document.addEventListener('keydown', function (e) {
    var code = e.keyCode || e.which || 0;
    if (code === 10009 || code === 461 || code === 27) {
      if (e.preventDefault) e.preventDefault();
      notifyParentExit();
      return;
    }
    if (code === 37 || code === 38 || code === 39 || code === 40 || code === 32) {
      if (e.preventDefault) e.preventDefault();
    }
    if (code === 13) {
      triggerPrimaryTapOrClick();
      dispatchSyntheticKey('keydown', 32);
    }
  }, true);

  var swipeStartX = 0;
  var swipeStartY = 0;
  var swipeStartTime = 0;

  function onTouchStartGlobal(e) {
    if (!e.touches || !e.touches[0]) return;
    swipeStartX = e.touches[0].clientX;
    swipeStartY = e.touches[0].clientY;
    swipeStartTime = Date.now();
  }

  function onTouchEndGlobal(e) {
    if (!e.changedTouches || !e.changedTouches[0]) return;
    var target = e.target;
    if (target && target.closest && target.closest('#riffan-touch-dpad')) return;
    var dx = e.changedTouches[0].clientX - swipeStartX;
    var dy = e.changedTouches[0].clientY - swipeStartY;
    var dt = Date.now() - swipeStartTime;
    var absDx = Math.abs(dx);
    var absDy = Math.abs(dy);

    if (absDx < 16 && absDy < 16 && dt < 400) {
      triggerPrimaryTapOrClick();
      processRemoteAction(13, 'keydown');
      setTimeout(function () { processRemoteAction(13, 'keyup'); }, 60);
      return;
    }

    if (Math.max(absDx, absDy) >= 20) {
      var simulatedCode = 0;
      if (absDx > absDy) {
        simulatedCode = dx > 0 ? 39 : 37;
      } else {
        simulatedCode = dy > 0 ? 40 : 38;
      }
      if (simulatedCode > 0) {
        processRemoteAction(simulatedCode, 'keydown');
        setTimeout(function () { processRemoteAction(simulatedCode, 'keyup'); }, 80);
      }
    }
  }

  window.addEventListener('touchstart', onTouchStartGlobal, { passive: true });
  window.addEventListener('touchend', onTouchEndGlobal, { passive: true });

  function mountTouchDpadIfRequested() {
    var search = String(window.location.search || '');
    if (search.indexOf('dpad=1') === -1 || !document.body) return;
    if (document.getElementById('riffan-touch-dpad')) return;

    var wrap = document.createElement('div');
    wrap.id = 'riffan-touch-dpad';
    wrap.style.cssText = 'position:fixed;bottom:10px;left:8px;right:8px;display:flex;justify-content:space-between;align-items:flex-end;pointer-events:none;z-index:99999;font-family:sans-serif;';

    function makePadBtn(label, code, styleExtra) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = 'pointer-events:auto;width:40px;height:40px;border-radius:10px;border:1px solid rgba(255,255,255,0.22);background:rgba(15,23,42,0.72);color:#fff;font-weight:800;font-size:14px;touch-action:manipulation;user-select:none;backdrop-filter:blur(6px);' + (styleExtra || '');
      b.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        processRemoteAction(code, 'keydown');
      });
      b.addEventListener('pointerup', function (ev) {
        ev.preventDefault();
        processRemoteAction(code, 'keyup');
      });
      return b;
    }

    var cross = document.createElement('div');
    cross.style.cssText = 'display:grid;grid-template-columns:repeat(3,40px);grid-template-rows:repeat(2,40px);gap:4px;';
    var spacer = document.createElement('div');
    cross.appendChild(spacer);
    cross.appendChild(makePadBtn('▲', 38));
    cross.appendChild(document.createElement('div'));
    cross.appendChild(makePadBtn('◀', 37));
    cross.appendChild(makePadBtn('▼', 40));
    cross.appendChild(makePadBtn('▶', 39));

    var actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:6px;align-items:center;';
    actions.appendChild(makePadBtn('OK', 13, 'width:56px;height:48px;border-radius:14px;background:rgba(37,99,235,0.85);font-size:15px;'));

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.style.cssText = 'pointer-events:auto;width:28px;height:28px;border-radius:50%;border:none;background:rgba(239,68,68,0.75);color:#fff;font-size:12px;font-weight:bold;margin-left:4px;';
    closeBtn.onclick = function () {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    };
    actions.appendChild(closeBtn);

    wrap.appendChild(cross);
    wrap.appendChild(actions);
    document.body.appendChild(wrap);
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(focusPlayableSurface, 180);
    setTimeout(mountTouchDpadIfRequested, 220);
  } else {
    window.addEventListener('DOMContentLoaded', function () {
      setTimeout(focusPlayableSurface, 180);
      setTimeout(mountTouchDpadIfRequested, 220);
    });
  }
})();
