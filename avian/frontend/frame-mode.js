/* Picture frame mode: for a wall tablet showing the collage.
 *
 * - Hides the "your birds" / "Heard Recently" heading so only birds show.
 * - Hides the time window, view switcher and menu until the screen is
 *   touched; they fade out again after a few seconds of no touches.
 *   The first touch only wakes the controls, so it never opens a bird.
 * - Keeps the screen on (Wake Lock API, where the browser has it).
 * - On a touch, asks for full screen where the browser allows it (iPad
 *   Safari hides the status bar in full screen).
 *
 * Turn it on with ?frame=1 (or the switch at the bottom of the menu),
 * off with ?frame=0. The choice is kept in this browser's localStorage, so
 * a home screen app keeps it without the query string.
 *
 * Kept in its own file so it merges cleanly with upstream apt.js. */
(function () {
  'use strict';
  var KEY = 'bird:frame';
  var WAKE_MS = 6000;
  var body = document.body;

  function read() { try { return localStorage.getItem(KEY) === 'on'; } catch (e) { return false; } }
  function write(on) {
    try { if (on) localStorage.setItem(KEY, 'on'); else localStorage.removeItem(KEY); } catch (e) { }
  }

  var param = /[?&]frame=(1|0)\b/.exec(location.search);
  if (param) write(param[1] === '1');

  var on = false, awake = false, sleepTimer = null, swallowClickUntil = 0, wakeLock = null;

  function isOpen(id) {
    var el = document.getElementById(id);
    return !!el && el.getAttribute('aria-hidden') === 'false';
  }
  function overlayOpen() {
    return body.classList.contains('admin-on')
      || isOpen('menu-dd') || isOpen('postcard-modal') || isOpen('about-modal');
  }
  function isControl(target) {
    return !!(target && target.closest
      && target.closest('.top, .menu-shell, #slider, .return-to-atlas'));
  }

  function scheduleSleep() {
    clearTimeout(sleepTimer);
    sleepTimer = setTimeout(function () {
      // Keep the controls up while the menu or a card is open.
      if (overlayOpen()) { scheduleSleep(); return; }
      setAwake(false);
    }, WAKE_MS);
  }
  function setAwake(next) {
    awake = next;
    body.classList.toggle('frame-awake', next);
    if (next) scheduleSleep(); else clearTimeout(sleepTimer);
  }

  function goFullscreen() {
    var d = document, el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) return;
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    try {
      var p = req.call(el);
      if (p && p.catch) p.catch(function () { });
    } catch (e) { }
  }
  function keepScreenOn() {
    if (!on || wakeLock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (lock) {
      wakeLock = lock;
      lock.addEventListener('release', function () { wakeLock = null; });
    }).catch(function () { });
  }
  function letScreenSleep() {
    if (wakeLock) { try { wakeLock.release(); } catch (e) { } wakeLock = null; }
  }

  var toggle = null;
  function syncToggle() {
    if (toggle) toggle.setAttribute('aria-checked', on ? 'true' : 'false');
  }
  function setFrame(next, persist) {
    on = !!next;
    if (persist) write(on);
    body.classList.toggle('frame-mode', on);
    setAwake(false);
    syncToggle();
    if (on) keepScreenOn(); else letScreenSleep();
    // The collage packs to its box; hiding the heading makes the box taller.
    window.dispatchEvent(new Event('resize'));
  }

  document.addEventListener('pointerdown', function (event) {
    if (!on) return;
    if (!awake && !isControl(event.target)) {
      // This touch only shows the controls: don't let it open a bird.
      event.preventDefault();
      event.stopPropagation();
      swallowClickUntil = Date.now() + 800;
    }
    setAwake(true);
  }, { capture: true, passive: false });

  document.addEventListener('click', function (event) {
    if (Date.now() < swallowClickUntil) {
      swallowClickUntil = 0;
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  // Full screen and wake lock need a user gesture; pointerup and touchend
  // count as one for touches, pointerdown does not.
  function gesture() { if (on) { goFullscreen(); keepScreenOn(); } }
  document.addEventListener('pointerup', gesture, true);
  document.addEventListener('touchend', gesture, true);
  document.addEventListener('visibilitychange', keepScreenOn);

  // A switch at the foot of the menu, so frame mode can be turned off
  // without editing the home screen bookmark. No admin password needed:
  // it only changes this browser.
  var footer = document.querySelector('.menu-footer');
  if (footer) {
    var row = document.createElement('div');
    row.className = 'frame-toggle-row';
    row.innerHTML = '<span>picture frame</span>'
      + '<button type="button" class="switch" role="switch" aria-label="Picture frame mode" aria-checked="false"></button>';
    toggle = row.querySelector('button');
    toggle.addEventListener('click', function () { setFrame(!on, true); });
    footer.parentNode.insertBefore(row, footer);
  }

  setFrame(read(), false);
})();
