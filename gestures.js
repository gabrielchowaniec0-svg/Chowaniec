// Chowaniec gestures, on every page (added by /pwa.js):
//
// 1. Springy sheets (phones): any bottom sheet can be pulled down to close. It follows the finger, the dimmed
//    background fades with it, pulling up stretches it a little (rubber band), and letting go either springs it back
//    or, after a long enough pull or a quick flick, slides it away.
//    Works for the shared .ch-sheet (design.css) and the chat's own sheets (chat info, message menu, pop-up forms).
//    A sheet that scrolls only starts moving once its list is at the top.
//
// 2. Pull to refresh: at the top of a page, pull down and let go. A ring fills as you pull, spins while the page
//    fetches fresh data, then shows a tick. Pages say how to refresh with
//      window.ChowaniecRefresh = function () { return promise; }   (resolve to false when it couldn't)
//    Pages without one don't get pull to refresh (a reload could lose something half typed). <html data-no-ptr> turns it off.
(function () {
  'use strict';
  if (window.ChowaniecGestures) return;
  var root = document.documentElement;
  var reduced = function () { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || root.classList.contains('reduce-motion'); };
  var phone = function () { return !window.matchMedia || window.matchMedia('(max-width: 639.98px)').matches; };
  function hap(k) { try { if (window.ChowaniecHaptics) window.ChowaniecHaptics.tap(k); } catch (e) { /* ignore */ } }
  var SPRING = 'cubic-bezier(.3,1.35,.45,1)';

  var css = document.createElement('style');
  css.textContent = [
    '.ch-ptr{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 6px);z-index:9500;width:40px;height:40px;margin-left:-20px;border-radius:50%;pointer-events:none;',
    'display:grid;place-items:center;background:var(--ch-surface,#fff);color:var(--ch-text,#111);box-shadow:0 6px 20px -6px rgba(0,0,0,.35),0 0 0 1px var(--ch-line,rgba(0,0,0,.08));',
    'transform:translateY(-70px) scale(.6);opacity:0}',
    '.ch-ptr.anim{transition:transform .45s ' + SPRING + ',opacity .2s ease}',
    '.ch-ptr svg{display:block}',
    '.ch-ptr .ring{transition:stroke-dashoffset .08s linear}',
    '.ch-ptr.spin svg.r{animation:ch-ptr-spin .8s linear infinite}',
    '.ch-ptr.spin .ring{stroke-dashoffset:40 !important;transition:stroke-dashoffset .2s ease}',
    '.ch-ptr .tick{display:none}',
    '.ch-ptr.done svg.r{display:none}.ch-ptr.done .tick{display:block;animation:ch-ptr-pop .35s ' + SPRING + ' both}',
    '@keyframes ch-ptr-spin{to{transform:rotate(360deg)}}',
    '@keyframes ch-ptr-pop{from{transform:scale(.4)}to{transform:none}}'
  ].join('');
  (document.head || root).appendChild(css);

  // ---------------- springy sheets ----------------
  // Which panels can be pulled, and how each one closes.
  function sheetFor(target) {
    var p;
    if ((p = target.closest('.ch-sheet__panel'))) {
      var el = p.closest('.ch-sheet');
      if (!el || !el.classList.contains('is-open')) return null;
      return { panel: p, dim: el, dimIsParent: true, close: function () { if (el._chSheet) el._chSheet.close(); else el.click(); } };
    }
    if ((p = target.closest('#info-sheet'))) {
      return { panel: p, dim: document.getElementById('sheet-backdrop'), close: function () { var b = document.getElementById('sheet-backdrop'); if (b) b.click(); } };
    }
    if ((p = target.closest('#action-menu'))) {
      return { panel: p, dim: document.getElementById('action-backdrop'), close: function () { var b = document.getElementById('action-backdrop'); if (b) b.click(); } };
    }
    if ((p = target.closest('.sheet-modal .sheet-card'))) {
      var m = p.closest('.sheet-modal');
      return { panel: p, dim: m, dimIsParent: true, close: function () { m.dispatchEvent(new MouseEvent('click', { bubbles: true })); } };
    }
    return null;
  }
  // The thing that scrolls between the finger and the panel (if any), so a list scrolls before the sheet moves.
  function scrolledDown(target, panel) {
    for (var n = target; n && n !== panel.parentNode; n = n.parentNode) {
      if (n.nodeType !== 1) continue;
      if (n.scrollTop > 0 && n.scrollHeight > n.clientHeight + 2) {
        var oy = getComputedStyle(n).overflowY;
        if (oy === 'auto' || oy === 'scroll') return true;
      }
      if (n === panel) break;
    }
    return false;
  }
  function parseColor(c) {
    var m = /rgba?\(([^)]+)\)/.exec(c || '');
    if (!m) return null;
    var p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }

  var sd = null;      // the sheet being pulled
  function sheetStart(e) {
    if (e.touches.length !== 1 || !phone()) { sd = null; return; }
    var t = e.target;
    if (!t.closest || t.closest('input[type="range"], textarea, select, [contenteditable="true"], [data-no-sheet-drag], .ch-nav')) return;
    var s = sheetFor(t);
    if (!s) return;
    var handle = !!t.closest('.ch-sheet__handle, .grabber');
    if (!handle && scrolledDown(t, s.panel)) return;
    var r = s.panel.getBoundingClientRect();
    if (r.bottom < window.innerHeight - 40) return;   // not sitting on the bottom edge (a pop-over on a big screen)
    s.x = e.touches[0].clientX; s.y = e.touches[0].clientY; s.dy = 0; s.on = false; s.h = r.height;
    s.trail = [{ y: s.y, t: performance.now() }];
    sd = s;
  }
  function sheetMove(e) {
    if (!sd) return;
    var x = e.touches[0].clientX, y = e.touches[0].clientY, dy = y - sd.y, dx = x - sd.x;
    if (!sd.on) {
      if (Math.abs(dy) < 7 && Math.abs(dx) < 7) return;
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) { sd = null; return; }   // scrolling up or sideways: not ours
      sd.on = true;
      sd.y = y; dy = 0;
      sd.panel.style.transition = 'none';
      if (sd.dim) {
        sd.dim.style.transition = 'none';
        if (sd.dimIsParent) sd.bg = parseColor(getComputedStyle(sd.dim).backgroundColor);
      }
    }
    if (e.cancelable) e.preventDefault();
    sd.dy = dy;
    var shown = dy >= 0 ? dy : -Math.sqrt(-dy) * 2.2;      // pulling up only stretches a little
    sd.panel.style.transform = 'translateY(' + shown + 'px)';
    fade(sd, Math.max(0, Math.min(1, 1 - dy / (sd.h * 1.1))));
    sd.trail.push({ y: y, t: performance.now() });
    if (sd.trail.length > 6) sd.trail.shift();
  }
  function fade(s, f) {
    if (!s.dim) return;
    if (s.dimIsParent) {
      if (s.bg) s.dim.style.backgroundColor = 'rgba(' + s.bg.r + ',' + s.bg.g + ',' + s.bg.b + ',' + (s.bg.a * f).toFixed(3) + ')';
    } else s.dim.style.opacity = String(f);
  }
  function sheetEnd() {
    var s = sd; sd = null;
    if (!s || !s.on) return;
    var a = s.trail[0], b = s.trail[s.trail.length - 1];
    var v = b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0;                 // px per ms, downwards
    var go = s.dy > Math.min(160, s.h * 0.33) || (v > 0.55 && s.dy > 24);
    var ease = reduced() ? '0s' : '';
    if (go) {
      var dur = Math.max(160, Math.min(320, (s.h - s.dy) / Math.max(v, 1.2)));
      s.panel.style.transition = ease || ('transform ' + dur + 'ms cubic-bezier(.2,.7,.4,1)');
      s.panel.style.transform = 'translateY(' + (s.h + 30) + 'px)';
      if (s.dim) { s.dim.style.transition = ease || ('background-color ' + dur + 'ms ease, opacity ' + dur + 'ms ease'); fade(s, 0); }
      hap('light');
      setTimeout(function () {
        s.close();
        setTimeout(function () { reset(s); }, 420);
      }, reduced() ? 0 : dur);
    } else {
      s.panel.style.transition = ease || ('transform .55s ' + SPRING);
      s.panel.style.transform = 'translateY(0px)';
      if (s.dim) { s.dim.style.transition = ease || 'background-color .3s ease, opacity .3s ease'; fade(s, 1); }
      setTimeout(function () { reset(s); }, 600);
    }
  }
  function reset(s) {
    s.panel.style.transition = ''; s.panel.style.transform = '';
    if (s.dim) { s.dim.style.transition = ''; s.dim.style.backgroundColor = ''; s.dim.style.opacity = ''; }
  }

  // ---------------- pull to refresh ----------------
  var PULL = 72;            // how far (after the stretch) the ring must come down
  var ptr = null, pd = null, busy = false;
  function ring() {
    if (ptr) return ptr;
    ptr = document.createElement('div');
    ptr.className = 'ch-ptr';
    ptr.setAttribute('aria-hidden', 'true');
    ptr.innerHTML = '<svg class="r" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">' +
      '<circle class="ring" cx="12" cy="12" r="8.5" stroke-dasharray="53.4" stroke-dashoffset="53.4" transform="rotate(-90 12 12)"/></svg>' +
      '<svg class="tick" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    document.body.appendChild(ptr);
    return ptr;
  }
  function atTop(t) {
    if ((window.scrollY || root.scrollTop || 0) > 0) return false;
    // inside a scrolled list (chat messages, a long panel): that list scrolls, not the page
    for (var n = t; n && n !== document.body; n = n.parentNode) {
      if (n.nodeType === 1 && n.scrollTop > 0) return false;
    }
    return true;
  }
  function ptrAllowed(t) {
    if (busy || typeof window.ChowaniecRefresh !== 'function' || root.hasAttribute('data-no-ptr') || !('ontouchstart' in window)) return false;
    if (/^\/(group|meet|watch|studio|games\/.)/.test(location.pathname)) return false;   // chats, calls and games have their own gestures
    if (root.style.overflow === 'hidden' || document.body.style.overflow === 'hidden') return false;   // a sheet or menu is open
    if (!t.closest || t.closest('.ch-sheet, .ch-nav, .modal, [role="dialog"], input, textarea, select, canvas, [data-no-ptr]')) return false;
    if (root.classList.contains('ch-nav-dragging')) return false;
    return atTop(t);
  }
  function ptrStart(e) {
    pd = null;
    if (e.touches.length !== 1 || !ptrAllowed(e.target)) return;
    pd = { x: e.touches[0].clientX, y: e.touches[0].clientY, on: false, d: 0, armed: false };
  }
  function ptrMove(e) {
    if (!pd) return;
    var dy = e.touches[0].clientY - pd.y, dx = e.touches[0].clientX - pd.x;
    if (!pd.on) {
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || (window.scrollY || 0) > 0) { pd = null; return; }
      pd.on = true; pd.y = e.touches[0].clientY; dy = 0;
      var el = ring();
      el.classList.remove('anim', 'done', 'spin');
    }
    if (e.cancelable) e.preventDefault();
    var d = Math.max(0, dy);
    var pull = d < PULL * 1.4 ? d * 0.62 : PULL * 0.87 + (d - PULL * 1.4) * 0.18;   // heavier the further it goes
    pd.d = pull;
    var p = Math.min(1, pull / PULL);
    ptr.style.transform = 'translateY(' + (pull - 20) + 'px) rotate(' + (p * 220) + 'deg) scale(' + (0.6 + 0.4 * p) + ')';
    ptr.style.opacity = String(Math.min(1, p * 1.6));
    ptr.querySelector('.ring').style.strokeDashoffset = String(53.4 * (1 - p * 0.92));
    if (p >= 1 && !pd.armed) { pd.armed = true; hap('medium'); }
    else if (p < 1 && pd.armed) pd.armed = false;
  }
  function ptrEnd() {
    var d = pd; pd = null;
    if (!d || !d.on) return;
    ptr.classList.add('anim');
    if (!d.armed) { hide(); return; }
    busy = true;
    ptr.style.transform = 'translateY(' + (PULL * 0.75) + 'px) scale(1)';
    ptr.style.opacity = '1';
    ptr.classList.add('spin');
    var started = Date.now();
    var job;
    try { job = typeof window.ChowaniecRefresh === 'function' ? window.ChowaniecRefresh() : null; } catch (e) { job = null; }
    Promise.resolve(job).catch(function () { return false; }).then(function (ok) {
      setTimeout(function () {
        if (ok === false || navigator.onLine === false) { ptr.classList.remove('spin'); hap('warning'); hide(); return; }   // no tick when nothing came
        ptr.classList.remove('spin'); ptr.classList.add('done'); hap('success');
        setTimeout(hide, 650);
      }, Math.max(0, 550 - (Date.now() - started)));    // long enough to see that something happened
    });
  }
  function hide() {
    if (!ptr) return;
    ptr.classList.add('anim');
    ptr.style.transform = ''; ptr.style.opacity = '';
    setTimeout(function () { busy = false; if (ptr) ptr.classList.remove('spin', 'done'); }, 380);
  }

  // One set of listeners for both (sheets first: a pull inside a sheet is never a page refresh).
  document.addEventListener('touchstart', function (e) { sheetStart(e); if (!sd) ptrStart(e); else pd = null; }, { passive: true });
  document.addEventListener('touchmove', function (e) { if (sd) sheetMove(e); else if (pd) ptrMove(e); }, { passive: false });
  document.addEventListener('touchend', function () { sheetEnd(); ptrEnd(); });
  document.addEventListener('touchcancel', function () { if (sd) { sd.dy = 0; sd.trail = [sd.trail[0]]; } sheetEnd(); if (pd) pd.armed = false; ptrEnd(); });

  // ---------------- shrinking title on pages without the shared header ----------------
  // <h1 data-ch-collapse="Short title" data-back="#back-button">: once the big title scrolls away, a slim glass bar
  // fades in at the top with the short title (and the page's back button), like the shared .ch-header.
  function miniBar() {
    var h = document.querySelector('h1[data-ch-collapse]');
    if (!h || h._chMini || !('IntersectionObserver' in window)) return;
    h._chMini = true;
    if (!document.getElementById('ch-mini-css')) {
      var st = document.createElement('style');
      st.id = 'ch-mini-css';
      st.textContent = '.ch-minibar{position:fixed;top:0;left:0;right:0;z-index:40;display:flex;align-items:center;justify-content:center;min-height:52px;padding:env(safe-area-inset-top,0px) 56px 0;' +
        'background:var(--ch-glass-strong,rgba(255,255,255,.85));-webkit-backdrop-filter:saturate(1.8) blur(20px);backdrop-filter:saturate(1.8) blur(20px);border-bottom:1px solid var(--ch-line,rgba(0,0,0,.08));' +
        'color:var(--ch-text,#111);font:600 17px/1.2 var(--ch-font-ui,Outfit,system-ui,sans-serif);opacity:0;transform:translateY(-8px);pointer-events:none;transition:opacity .2s ease,transform .3s cubic-bezier(.22,1,.36,1)}' +
        '.ch-minibar.on{opacity:1;transform:none;pointer-events:auto}' +
        '.ch-minibar a{position:absolute;left:8px;bottom:4px;width:44px;height:44px;display:grid;place-items:center;border-radius:50%;color:inherit}' +
        '.ch-minibar a svg{width:22px;height:22px}' +
        '@media (min-width:1024px){html[data-nav="on"] .ch-minibar{left:var(--ch-rail-w,84px)}}' +
        '@media (prefers-reduced-motion:reduce){.ch-minibar{transform:none}}';
      document.head.appendChild(st);
    }
    var bar = document.createElement('div');
    bar.className = 'ch-minibar';
    bar.setAttribute('aria-hidden', 'true');
    var back = h.getAttribute('data-back') && document.querySelector(h.getAttribute('data-back'));
    bar.innerHTML = (back ? '<a href="' + (back.getAttribute('href') || '/') + '" tabindex="-1" aria-label="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></a>' : '') +
      '<span></span>';
    bar.querySelector('span').textContent = h.getAttribute('data-ch-collapse') || h.textContent;
    document.body.appendChild(bar);
    new IntersectionObserver(function (en) {
      var gone = !en[0].isIntersecting && en[0].boundingClientRect.top < 0;
      bar.classList.toggle('on', gone);
    }, { rootMargin: '-52px 0px 0px 0px' }).observe(h);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', miniBar); else miniBar();

  window.ChowaniecGestures = { refreshing: function () { return busy; } };
})();
