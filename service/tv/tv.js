/* The TV only shows what the server planned. Plain old JavaScript on purpose:
 * many restaurant TVs have browsers from 2017 or earlier. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var ui = $('ui'), video = $('v'), pictures = [$('a'), $('b')], front = 0;

  /* ---- what this TV remembers between restarts ---- */
  function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function save(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage is full or off */ } }
  var token = load('tv-token');
  var plan = load('tv-plan');
  var ahead = load('tv-clock') || 0; // server clock minus this TV's clock
  var state = null;                  // last answer: { status: 'play' | 'connect', ... }
  var online = true;
  var version = null;

  function now() { return Date.now() + ahead; }

  /* ---- words on the screen ---- */
  var shownUi = '';
  function turnUi(turn) {
    var w = window.innerWidth, h = window.innerHeight, side = turn === 90 || turn === 270;
    var W = side ? h : w, H = side ? w : h;
    ui.style.width = W + 'px';
    ui.style.height = H + 'px';
    ui.style.webkitTransformOrigin = ui.style.transformOrigin = '0 0';
    var t = turn === 90 ? 'translate(' + w + 'px,0) rotate(90deg)' : turn === 270 ? 'translate(0,' + h + 'px) rotate(-90deg)' : 'none';
    ui.style.webkitTransform = ui.style.transform = t;
    var tall = H > W;
    // On upright screens the same text sizes are kept a little smaller to fit the width.
    document.documentElement.style.fontSize = (tall ? Math.min(H, W * 1.78) * 0.0082 : Math.min(W, H * 1.78) / 100) + 'px';
    return tall ? ' tall' : '';
  }
  function showUi(kind, turn) {
    var tall = turnUi(turn || 0);
    shownUi = kind;
    ui.className = 'show ' + kind + tall;
  }
  function hideUi() {
    if (!shownUi) return;
    shownUi = '';
    ui.className = ui.className.replace('show', '');
  }
  function showName() {
    if (shownUi === 'name') return;
    var hidden = plan && plan.showName === false; // turned off in Settings: a black screen
    $('name').firstElementChild.textContent = plan && !hidden ? plan.restaurant : '';
    showUi('name', plan ? plan.screen.turn : 0);
    if (hidden) ui.className += ' blank';
  }
  function showConnect(s) {
    stopAds();
    var words = $('connect').querySelector('.words');
    words.children[0].textContent = s.was ? 'Reconnect ' + s.was : 'Connect this TV';
    $('code').textContent = s.code;
    words.children[2].textContent = s.was
      ? 'On your phone, open Screens, tap ' + s.was + ', then scan or type this code. The ads come back as they were.'
      : 'On your phone, open Screens, tap Add screen, then scan or type this code. You only do this once. After that, ads start when the TV turns on.';
    $('qr').innerHTML = s.qr;
    showUi('connect' + (s.was ? ' again' : ''), s.was ? load('tv-turn') : 0);
  }
  window.addEventListener('resize', function () {
    if (shownUi === 'name') { shownUi = ''; showName(); } else if (shownUi) showUi(shownUi, shownUi === 'offline' || shownUi === 'connect' ? 0 : load('tv-turn'));
  });

  /* ---- full screen ---- */
  /* A browser only hides its address bar after someone presses a button, never by itself.
   * So any button on the remote does it. The Android app and an installed page start full. */
  var page = document.documentElement, hint = $('hint'), started = Date.now();
  var goFull = page.requestFullscreen || page.webkitRequestFullscreen || page.webkitRequestFullScreen;
  function inFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement || document.webkitCurrentFullScreenElement); }
  function isFull() {
    return inFull() || /TvAdsApp/.test(navigator.userAgent) || window.innerHeight >= screen.height - 2
      || (window.matchMedia && matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches);
  }
  function pressed() {
    if (!goFull || isFull()) return;
    try {
      var p = goFull.call(page, { navigationUI: 'hide' });
      if (p && p.catch) p.catch(function () { /* this browser does not allow it */ });
    } catch (e) { /* nor this one */ }
    setTimeout(showHint, 500);
  }
  /* Stays while the TV waits for its code, but only for the first seconds over ads. */
  function showHint() {
    var wanted = goFull && !isFull() && (shownUi.indexOf('connect') === 0 || Date.now() - started < 12000);
    hint.className = wanted ? 'show' : '';
  }
  window.addEventListener('keydown', pressed);
  window.addEventListener('click', pressed);
  setInterval(showHint, 1000);

  /* ---- playing ---- */
  var playing = null; // the plan entry on the screen
  var playingUrl = '';
  var broken = {};    // files that would not load, and when

  function stopAds() {
    playing = null;
    pictures[0].className = pictures[1].className = 'layer';
    stopVideo();
  }
  function stopVideo() {
    video.className = 'layer';
    video.onplaying = video.onerror = video.onended = null;
    if (video.getAttribute('src')) {
      video.pause();
      video.removeAttribute('src');
      video.load(); // frees the TV's decoder
    }
  }
  /* Also changes when an ad was edited while it is on the screen. */
  function urlOf(e) { return e[2] != null && plan.files[e[2]] ? plan.files[e[2]].url : ''; }
  function sameEntry(a, b) { return a && b && a[0] === b[0] && a[2] === b[2] && urlOf(a) === playingUrl; }

  /* The entry for this moment. Without the server the TV repeats its own hour: every
   * screen of the restaurant repeats the same hour, so they still never clash. */
  function entryNow() {
    var t = now(), span = plan.until - plan.from;
    if (t > plan.until || t < plan.from) t = plan.from + (((t - plan.from) % span) + span) % span;
    for (var i = 0; i < plan.entries.length; i++) {
      var e = plan.entries[i];
      if (t >= e[0] && t < e[1]) return { e: e, i: i, into: (t - e[0]) / 1000 };
    }
    return null;
  }

  function failed(url) {
    broken[url] = Date.now();
    var any = false;
    for (var id in plan.files) if (!broken[plan.files[id].url]) any = true;
    if (!online && !any) { stopAds(); showUi('offline', plan.screen.turn); }
    else showName();
  }

  function show(found) {
    playing = found ? found.e : [0, 0, null];
    playingUrl = urlOf(playing);
    var file = found && found.e[2] != null && plan.files[found.e[2]];
    if (!file || (broken[file.url] && Date.now() - broken[file.url] < 60000)) {
      if (file) failed(file.url); else showName();
      stopVideo();
      return;
    }
    var mine = playing;
    if (file.kind === 'image') {
      var next = pictures[1 - front];
      next.onload = function () {
        if (playing !== mine) return;
        next.className = 'layer on';
        pictures[front].className = 'layer';
        front = 1 - front;
        hideUi();
        setTimeout(function () { if (playing === mine) stopVideo(); }, 700);
      };
      next.onerror = function () { if (playing === mine) { stopVideo(); failed(file.url); } };
      next.className = 'layer';
      next.removeAttribute('src');
      next.src = file.url;
    } else {
      stopVideo();
      video.onplaying = function () {
        if (playing !== mine) return;
        video.className = 'layer on';
        pictures[0].className = pictures[1].className = 'layer';
        hideUi();
      };
      video.onerror = function () { if (playing === mine) { stopVideo(); failed(file.url); } };
      video.muted = true;
      video.loop = true; // for a video that is alone on this screen
      video.src = file.url;
      var into = found.into % file.seconds;
      if (into > 1.5) {
        video.onloadedmetadata = function () {
          video.onloadedmetadata = null;
          try { video.currentTime = Math.min(into, Math.max(0, video.duration - 0.5)); } catch (e) { /* starts from the beginning */ }
        };
      }
      var p = video.play();
      if (p && p.catch) p.catch(function () { /* onerror tells us when it matters */ });
    }
    // Have the next picture ready before its turn.
    var after = plan.entries[found.i + 1] || plan.entries[0];
    var soon = after && after[2] != null && plan.files[after[2]];
    if (soon && soon.kind === 'image') new Image().src = soon.url;
  }

  function tick() {
    if (!plan || (state && state.status === 'connect')) return;
    var found = entryNow();
    var same = found ? sameEntry(found.e, playing) : playing && playing[2] === null;
    if (!same) show(found);
  }
  setInterval(tick, 250);

  /* ---- talking to the server ---- */
  var asking = false, askAgain = false, timer = null, events = null, eventsFor = '';

  function ask() {
    if (asking) { askAgain = true; return; }
    asking = true;
    clearTimeout(timer);
    var sent = Date.now(), done = false;
    var x = new XMLHttpRequest();
    x.open('GET', '/tv/state');
    x.timeout = 15000;
    if (token) x.setRequestHeader('X-TV-Token', token);
    function finish(answer) {
      if (done) return;
      done = true;
      asking = false;
      if (answer) got(answer, sent); else lost();
      if (askAgain) { askAgain = false; ask(); return; }
      timer = setTimeout(ask, !answer ? 5000 : answer.status === 'connect' ? 5000 : 25000);
    }
    x.onload = function () {
      var answer = null;
      if (x.status === 200) try { answer = JSON.parse(x.responseText); } catch (e) { /* not our server */ }
      finish(answer && answer.status ? answer : null);
    };
    x.onerror = x.ontimeout = x.onabort = function () { finish(null); };
    x.send();
  }

  /* The server cannot be reached. Saved ads keep running; the TV never drops its connection by itself. */
  function lost() {
    online = false;
    if (!plan || state && state.status === 'connect') { if (shownUi !== 'offline') { stopAds(); showUi('offline', 0); } }
  }

  function got(s, sent) {
    if (!online) broken = {};
    online = true;
    if (version && s.version !== version && !inFull()) { location.reload(); return; }
    // Loading again would bring the address bar back, so a full screen browser takes the
    // new page the next time the TV is turned on.
    if (!version) version = s.version;
    var took = Date.now() - sent;
    var clock = s.now + took / 2 - Date.now();
    if (Math.abs(clock - ahead) > 400) { ahead = clock; save('tv-clock', ahead); }
    if (s.token && s.token !== token) { token = s.token; save('tv-token', token); }
    var was = state;
    state = s;
    if (s.status === 'play') {
      var same = plan && plan.screen.turn === s.screen.turn && plan.restaurant === s.restaurant && plan.showName === s.showName;
      plan = { screen: s.screen, restaurant: s.restaurant, showName: s.showName, from: s.from, until: s.until, entries: s.entries, files: s.files };
      save('tv-plan', plan);
      save('tv-turn', s.screen.turn);
      // Start afresh after a connect or offline page, or when the words on the screen changed.
      if (!same || (shownUi && shownUi !== 'name')) playing = null;
      if (!same && shownUi === 'name') { shownUi = ''; showName(); }
      keepFiles();
      tick();
    } else {
      plan = null;
      save('tv-plan', null);
      if (shownUi.indexOf('connect') !== 0 || !was || was.code !== s.code) showConnect(s);
    }
    listen(s.status);
  }

  /* The server says when something changed, so new ads show at once. */
  function listen(status) {
    if (!window.EventSource || (events && eventsFor === status && events.readyState !== 2)) return;
    if (events) events.close();
    eventsFor = status;
    events = new EventSource('/tv/events', { withCredentials: true });
    events.addEventListener('changed', ask);
    var opened = false;
    events.onopen = function () { if (opened || status === 'play') ask(); opened = true; };
  }
  window.addEventListener('online', ask);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { ask(); stayAwake(); } });

  /* ---- keeping the files on the TV, so ads run without internet ---- */
  var worker = null, kept = '';
  function keepFiles() {
    if (!worker || !plan) return;
    var urls = [];
    for (var id in plan.files) urls.push(plan.files[id].url);
    urls.sort();
    if (urls.join() === kept) return;
    kept = urls.join();
    worker.postMessage({ keep: urls });
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/tv/sw.js', { scope: '/tv' }).then(function () {
      return navigator.serviceWorker.ready;
    }).then(function (reg) { worker = reg.active; keepFiles(); }).catch(function () { /* the browser's own cache is used */ });
    setInterval(function () { kept = ''; keepFiles(); }, 600000); // picks up downloads that failed
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  function stayAwake() {
    if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(function () { /* the TV decides */ });
  }

  stayAwake();
  tick(); // saved ads start at once, before the server answers
  ask();
})();
