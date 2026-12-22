// Chowaniec page loader: one calm, hand-drawn loading screen for every page, in the colours of the active theme.
//
// Load it in <head> right after /theme.js (it needs the theme's colours before the first paint):
//   <link rel="stylesheet" href="/theme.css"><script src="/theme.js"></script><script src="/loader.js"></script>
//
// What it does
//   - Arriving on a page: the page stays behind a cover in the theme's own background until it is really ready
//     (HTML read, Tailwind styles built, tab bar drawn, fonts in, first data in), then it is shown once. Nothing
//     pops in piece by piece. If the page is ready quickly, the cover goes before anyone sees it; the drawing only
//     appears when loading takes longer than about 150 ms.
//   - Leaving a page: if the next page hasn't arrived after 150 ms, the same drawing fades in over the old page, and
//     carries on (in step) on the new one. The tab bar stays where it is the whole time.
//   - Styles (Settings -> Appearance -> Loading animation, saved with the look): monogram, sparkle, plane, home,
//     skeleton, none. People who prefer less motion get a still drawing with a soft fade.
//   - Only transform / opacity / stroke-dashoffset are animated, so it stays smooth on a phone.
//
// A page can wait for its first data in two ways, both with a time limit so the cover can never get stuck:
//   <div data-cl-pending>...</div>        the cover waits until this placeholder is replaced, removed or hidden
//   <html data-cl-wait="#some-id">        the cover waits until this selector matches
//   .cl-rows (with <i> children)          shimmering placeholder rows for lists (works well with data-cl-pending)
//   <span data-cl-mark></span>            a small copy of the chosen drawing, for waits inside a page
//
// window.ChowaniecLoader = {
//   styles()            -> [{ id, name, desc }]
//   get() / set(id)     -> the chosen style (set saves it with the look through ChowaniecTheme)
//   markup(id)          -> HTML of one style's drawing (for previews)
//   show(opts) / hide() -> show the loader by hand, e.g. during a long job. opts: { style, delay }
//   hold(name, ms) / release(name)   keep the arrival cover up until release (or ms, default 1500)
//   mountPicker(el)     -> the picker used in Settings
// }
(function () {
  'use strict';
  if (window.ChowaniecLoader) return;
  var root = document.documentElement;
  var startedAt = performance.now();
  var LS_LOOK = 'chowaniec_look', SS_T = 'chowaniec_cl_t';
  var SHOW_AFTER = 150;      // ms before the drawing appears
  var HARD_CAP = 4500;       // ms: the arrival cover never stays longer than this
  var DEFAULT = 'monogram';

  var STYLES = [
    { id: 'monogram', name: 'Monogram', desc: 'A C that draws itself' },
    { id: 'sparkle', name: 'Sparkle', desc: 'A star that blooms' },
    { id: 'plane', name: 'Paper plane', desc: 'Folds up and flies' },
    { id: 'home', name: 'Home', desc: 'A little house' },
    { id: 'skeleton', name: 'Outline', desc: 'A shimmer of the page' },
    { id: 'none', name: 'Simple', desc: 'Just a soft fade' }
  ];
  var VALID = {};
  STYLES.forEach(function (s) { VALID[s.id] = 1; });

  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } }
  function chosen() {
    try { var l = JSON.parse(localStorage.getItem(LS_LOOK) || 'null'); if (l && VALID[l.loader]) return l.loader; } catch (e) { /* ignore */ }
    return DEFAULT;
  }

  // ---------- the drawings (120 x 120, stroke = currentColor). Every stroke has pathLength 1 so it can draw itself. ----------
  var SVG = '<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
  var TWINKLE = 'M0 -13 C1.2 -4.5 4.5 -1.2 13 0 C4.5 1.2 1.2 4.5 0 13 C-1.2 4.5 -4.5 1.2 -13 0 C-4.5 -1.2 -1.2 -4.5 0 -13Z';
  function p(d, cls, extra) { return '<path pathLength="1" class="' + cls + '" d="' + d + '"' + (extra || '') + '/>'; }
  var MARKS = {
    // A hand-drawn C with a twinkle where the pen lifts off.
    monogram: SVG + '<g class="cl-boil"><g class="cl-breathe">' +
      p('M86 41 C79 26 60 19 44 27 C27 36 20 58 29 77 C38 95 61 101 79 91 C83 89 86 86 89 82', 'cl-s cl-loop') +
      '</g><g transform="translate(95 25)"><path class="cl-pop cl-fill" d="' + TWINKLE + '"/></g>' +
      '<circle class="cl-pop cl-pop2 cl-fill" cx="103" cy="47" r="2.6"/></g></svg>',
    // A four-point star that draws itself, fills softly and throws off two small twinkles.
    sparkle: SVG + '<g class="cl-boil"><g class="cl-sway">' +
      '<path class="cl-glow" d="M60 21 C62.5 44 76 57.5 99 60 C76 62.5 62.5 76 60 99 C57.5 76 44 62.5 21 60 C44 57.5 57.5 44 60 21Z"/>' +
      p('M60 21 C62.5 44 76 57.5 99 60 C76 62.5 62.5 76 60 99 C57.5 76 44 62.5 21 60 C44 57.5 57.5 44 60 21Z', 'cl-s cl-loop') +
      p('M77 43 L86 34', 'cl-s cl-loop cl-d1') + p('M77 77 L86 86', 'cl-s cl-loop cl-d2') + p('M43 77 L34 86', 'cl-s cl-loop cl-d3') + p('M43 43 L34 34', 'cl-s cl-loop cl-d4') +
      '</g><g transform="translate(99 22) scale(.62)"><path class="cl-pop cl-fill" d="' + TWINKLE + '"/></g>' +
      '<g transform="translate(22 99) scale(.46)"><path class="cl-pop cl-pop2 cl-fill" d="' + TWINKLE + '"/></g></g></svg>',
    // A paper plane that draws itself, then rides a dashed breeze.
    plane: SVG + '<g class="cl-boil">' +
      '<path class="cl-trail" d="M6 96 C20 106 40 102 52 86"/>' +
      '<g class="cl-fly">' + p('M30 62 L101 27 L72 99 L59 70 Z', 'cl-s cl-once') + p('M59 70 L101 27', 'cl-s cl-once cl-d2') + '</g></g></svg>',
    // A little house; a heart drifts up from the chimney.
    home: SVG + '<g class="cl-boil">' +
      p('M22 60 L60 27 L98 60', 'cl-s cl-once') + p('M32 53 V96 H88 V53', 'cl-s cl-once cl-d1') + p('M52 96 V74 H68 V96', 'cl-s cl-once cl-d2') + p('M78 43 V31 H87 V50', 'cl-s cl-once cl-d2') +
      '<g transform="translate(82.5 20)"><path class="cl-rise cl-fill" d="M0 6 C-9 -1 -5 -8 0 -3.5 C5 -8 9 -1 0 6Z"/></g>' +
      '<g transform="translate(82.5 20)"><path class="cl-rise cl-rise2 cl-fill" d="M0 6 C-9 -1 -5 -8 0 -3.5 C5 -8 9 -1 0 6Z"/></g></g></svg>',
    // A shimmer in the shape of a page.
    skeleton: '<div class="cl-sk" aria-hidden="true"><b class="cl-sk-a"></b><b class="cl-sk-b"></b><b class="cl-sk-c"></b>' +
      '<span><b class="cl-sk-o"></b><b class="cl-sk-l"></b><b class="cl-sk-m"></b></span><span><b class="cl-sk-o"></b><b class="cl-sk-l"></b><b class="cl-sk-m"></b></span>' +
      '<span><b class="cl-sk-o"></b><b class="cl-sk-l"></b><b class="cl-sk-m"></b></span><b class="cl-sk-d"></b></div>',
    none: ''
  };
  function markup(id) { return MARKS[VALID[id] ? id : DEFAULT]; }

  // ---------- styles ----------
  var EASE = 'cubic-bezier(.45,.05,.25,1)';
  var css = [
    '#cl-cover{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;overflow:hidden;',
    'background:var(--page-bg,var(--bg,#fafafa));background-color:var(--bg,#fafafa);background-attachment:fixed;color:var(--accent-text,var(--text,#18181b));',
    'opacity:1;transition:opacity .28s ease;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;contain:layout paint}',
    '#cl-cover.cl-enter{animation:cl-fade .24s ease both}',
    '#cl-cover.cl-out{opacity:0;pointer-events:none}',
    '#cl-cover .cl-mark{width:112px;height:112px;opacity:0;animation:cl-fade .42s ease var(--cl-wait,150ms) forwards;transition:transform .3s ease}',
    '#cl-cover.cl--skeleton .cl-mark{position:absolute;inset:0;width:auto;height:auto}',
    '#cl-cover.cl-cont .cl-mark{opacity:1;animation:none}',
    'html.cl-on .ch-nav{z-index:2147483001}',
    '.cl-mark svg{display:block;width:100%;height:100%;overflow:visible}',
    '.cl-mark svg *{transform-box:fill-box;transform-origin:center}',
    '.cl-fill{fill:currentColor;stroke:none}',
    '[data-cl-mark]{display:inline-block;width:56px;height:56px;color:var(--accent-text,currentColor)}',
    '#cl-cover.cl-out .cl-mark{animation:cl-gone .14s ease forwards}','@keyframes cl-gone{to{opacity:0}}',
    '.cl-s{stroke-dasharray:1 1.5;stroke-dashoffset:0}',   // the gap is wider than the line, so a round pen tip never leaves a stray dot
    // a stroke that draws itself, rests, then runs off its far end; over and over
    '.cl-loop{animation:cl-loop 2.7s ' + EASE + ' var(--cl-d,0ms) infinite backwards}',
    '.cl-loop.cl-d1{animation-delay:calc(var(--cl-d,0ms) + 90ms)}.cl-loop.cl-d2{animation-delay:calc(var(--cl-d,0ms) + 160ms)}',
    '.cl-loop.cl-d3{animation-delay:calc(var(--cl-d,0ms) + 230ms)}.cl-loop.cl-d4{animation-delay:calc(var(--cl-d,0ms) + 300ms)}',
    // a stroke that draws itself once and stays
    '.cl-once{animation:cl-draw .85s ' + EASE + ' var(--cl-d,0ms) backwards}',
    '.cl-once.cl-d1{animation-delay:calc(var(--cl-d,0ms) + 280ms)}.cl-once.cl-d2{animation-delay:calc(var(--cl-d,0ms) + 560ms)}',
    '.cl-pop{animation:cl-pop 2.7s cubic-bezier(.34,1.4,.5,1) var(--cl-d,0ms) infinite backwards}',
    '.cl-pop2{animation-delay:calc(var(--cl-d,0ms) + 170ms)}',
    '.cl-breathe{animation:cl-breathe 2.7s ease-in-out var(--cl-d,0ms) infinite}',
    '.cl-sway{animation:cl-sway 5.4s ease-in-out var(--cl-d,0ms) infinite}',
    '.cl-glow{fill:currentColor;stroke:none;opacity:.14;animation:cl-glow 2.7s ease-in-out var(--cl-d,0ms) infinite backwards}',
    '.cl-boil{animation:cl-boil .64s steps(1,end) var(--cl-d,0ms) infinite}',
    '.cl-fly{animation:cl-fly 2.6s ease-in-out calc(var(--cl-d,0ms) + 900ms) infinite}',
    '.cl-trail{stroke-width:3.6;stroke-dasharray:6 9;opacity:.5;animation:cl-fade .5s ease calc(var(--cl-d,0ms) + 800ms) backwards,cl-march 1.3s linear var(--cl-d,0ms) infinite}',
    '.cl-rise{opacity:0;animation:cl-rise 2.4s ease-out calc(var(--cl-d,0ms) + 1100ms) infinite}',
    '.cl-rise2{animation-delay:calc(var(--cl-d,0ms) + 2300ms)}',
    '@keyframes cl-fade{from{opacity:0}to{opacity:1}}',
    '@keyframes cl-draw{from{stroke-dashoffset:1.08}to{stroke-dashoffset:0}}',
    '@keyframes cl-loop{0%{stroke-dashoffset:1.08}36%,68%{stroke-dashoffset:0}100%{stroke-dashoffset:-1.08}}',
    '@keyframes cl-pop{0%,30%{opacity:0;transform:scale(.2) rotate(-40deg)}44%,70%{opacity:1;transform:none}86%,100%{opacity:0;transform:scale(.2) rotate(40deg)}}',
    '@keyframes cl-glow{0%,30%{opacity:0;transform:scale(.86)}48%,66%{opacity:.14;transform:none}84%,100%{opacity:0;transform:scale(.86)}}',
    '@keyframes cl-breathe{0%,100%{transform:scale(.97)}50%{transform:scale(1.03)}}',
    '@keyframes cl-sway{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(7deg)}}',
    '@keyframes cl-boil{0%{transform:none}33%{transform:translate(.5px,-.4px) rotate(.7deg)}66%{transform:translate(-.4px,.5px) rotate(-.6deg)}}',
    '@keyframes cl-fly{0%,100%{transform:translate(0,0) rotate(0)}50%{transform:translate(5px,-7px) rotate(-4deg)}}',
    '@keyframes cl-march{to{stroke-dashoffset:-30}}',
    '@keyframes cl-rise{0%{opacity:0;transform:translateY(8px) scale(.5)}25%{opacity:.9}100%{opacity:0;transform:translate(7px,-26px) scale(1.05)}}',
    // skeleton page
    '.cl-sk{position:absolute;inset:0;margin:0 auto;max-width:640px;padding:calc(env(safe-area-inset-top,0px) + 26px) 20px 0;display:flex;flex-direction:column;gap:14px}',
    '.cl-sk b,.cl-rows i{display:block;position:relative;overflow:hidden;border-radius:12px;background:rgba(128,128,128,.16);background:color-mix(in srgb,var(--text,#808080) 10%,transparent)}',
    '.cl-sk b::after,.cl-rows i::after{content:"";position:absolute;inset:0;transform:translateX(-100%);background:linear-gradient(100deg,transparent 15%,var(--surface,rgba(255,255,255,.7)) 50%,transparent 85%);opacity:.55;animation:cl-sheen 1.6s ease-in-out var(--cl-d,0ms) infinite}',
    'html[data-theme="dark"] .cl-sk b::after,html[data-theme="dark"] .cl-rows i::after{opacity:.5;background:linear-gradient(100deg,transparent 15%,var(--surface-3,rgba(255,255,255,.12)) 50%,transparent 85%)}',
    '@keyframes cl-sheen{0%{transform:translateX(-100%)}60%,100%{transform:translateX(100%)}}',
    '.cl-sk-a{width:34px;height:34px;border-radius:50%!important}.cl-sk-b{width:52%;height:34px;margin-top:10px}.cl-sk-c{width:78%;height:14px;margin-bottom:12px}',
    '.cl-sk span{display:grid;grid-template-columns:46px 1fr;grid-template-rows:auto auto;gap:9px 14px;align-items:center;padding:14px;border-radius:20px;border:1px solid var(--line,rgba(128,128,128,.18))}',
    '.cl-sk-o{grid-row:1 / 3;width:46px;height:46px;border-radius:50%!important}.cl-sk-l{width:58%;height:14px}.cl-sk-m{width:86%;height:11px}.cl-sk-d{height:120px;border-radius:20px!important}',
    // shimmering rows for lists inside a page
    '.cl-rows{display:block;padding:2px 0}.cl-rows i{height:46px;margin:12px 0;border-radius:14px}.cl-rows i:nth-child(3n+2){width:86%}.cl-rows i:nth-child(3n){width:68%}',
    // picker (Settings)
    '.cl-pick{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:12px}',
    '@media (min-width:560px){.cl-pick{grid-template-columns:repeat(6,minmax(0,1fr))}}',
    '.cl-tile{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px 9px;min-height:44px;border-radius:16px;border:1.5px solid var(--line,rgba(128,128,128,.2));background:var(--surface-2,transparent);color:var(--text,inherit);font:inherit;font-size:12.5px;font-weight:600;line-height:1.2;text-align:center;cursor:pointer;-webkit-tap-highlight-color:transparent}',
    '.cl-tile[aria-pressed="true"]{border-color:var(--accent,currentColor);box-shadow:0 0 0 1.5px var(--accent,currentColor) inset}',
    '.cl-tile:focus-visible{outline:2px solid var(--accent,currentColor);outline-offset:2px}',
    '.cl-tile .cl-mark{width:54px;height:54px;position:relative;color:var(--accent-text,currentColor)}',
    '.cl-tile .cl-sk{padding:5px 6px 0;gap:4px}.cl-tile .cl-sk b{border-radius:3px}.cl-tile .cl-sk-a{width:8px;height:8px}.cl-tile .cl-sk-b{height:7px;margin-top:1px}.cl-tile .cl-sk-c{height:4px;margin-bottom:1px}',
    '.cl-tile .cl-sk span{grid-template-columns:9px 1fr;gap:2px 4px;padding:3px;border-radius:5px}.cl-tile .cl-sk-o{width:9px;height:9px}.cl-tile .cl-sk-l{height:3px}.cl-tile .cl-sk-m{height:3px}.cl-tile .cl-sk-d,.cl-tile .cl-sk span:nth-of-type(n+3){display:none}',
    '.cl-tile .cl-dot{width:100%;height:100%;border-radius:14px;background:var(--shimmer-a,rgba(128,128,128,.16));animation:cl-soft 2.4s ease-in-out infinite}',
    '@keyframes cl-soft{0%,100%{opacity:.35}50%{opacity:1}}',
    // less motion: a still drawing and a calm fade (these beat the blanket "no animation" rule in theme.css)
    'html[data-motion="reduced"] .cl-mark *,html[data-motion="reduced"] .cl-rows i::after{animation:none!important}',
    'html[data-motion="reduced"] #cl-cover .cl-mark{animation-duration:.3s!important;transition:none}',
    'html[data-motion="reduced"] #cl-cover{transition-duration:.3s!important}',
    'html[data-motion="reduced"] #cl-cover.cl-enter{animation-duration:.3s!important}',
    'html[data-motion="reduced"] .cl-rise{opacity:.9}',
    '@media (prefers-reduced-motion:reduce){.cl-mark *,.cl-rows i::after{animation:none!important}.cl-rise{opacity:.9}#cl-cover .cl-mark{transition:none}}'
  ].join('');
  var st = document.createElement('style');
  st.id = 'cl-css';
  st.textContent = css;
  (document.head || root).appendChild(st);

  // ---------- the cover ----------
  var cover = null, coverKind = '', painted = false, removeTimer = 0;
  function makeCover(kind, opts) {
    opts = opts || {};
    clearTimeout(removeTimer);
    if (cover) cover.remove();
    var id = VALID[opts.style] ? opts.style : chosen();
    var el = document.createElement('div');
    el.id = 'cl-cover';
    el.className = 'cl--' + id + (opts.enter ? ' cl-enter' : '') + (opts.cont ? ' cl-cont' : '');
    el.setAttribute('role', 'status');
    el.setAttribute('aria-label', 'Loading');
    if (opts.phase) el.style.setProperty('--cl-d', '-' + Math.round(opts.phase) + 'ms');
    if (opts.wait != null) el.style.setProperty('--cl-wait', Math.max(0, Math.round(opts.wait)) + 'ms');
    el.innerHTML = '<div class="cl-mark">' + markup(id) + '</div>';
    (document.body || root).appendChild(el);
    root.classList.add('cl-on');
    cover = el; coverKind = kind; painted = false;
    var mine = el;
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (cover === mine) painted = true; }); });
    return el;
  }
  function dropCover(instant) {
    var el = cover;
    if (!el) return;
    cover = null; coverKind = '';
    ssSet(SS_T, null);
    var gone = function () { el.remove(); if (!cover) root.classList.remove('cl-on'); };
    if (instant) { gone(); return; }
    el.classList.remove('cl-enter');
    el.classList.add('cl-out');
    removeTimer = setTimeout(gone, 320);
  }

  // ---------- arriving: keep the page behind the cover until it is ready ----------
  var holds = {}, booted = false, lifted = false, obs = null, checks = [], vtStart = 0;
  function hold(name, ms) {
    if (lifted || holds[name]) return;
    holds[name] = setTimeout(function () { release(name); }, ms || 1500);
  }
  function release(name) {
    if (!holds[name]) return;
    clearTimeout(holds[name]);
    delete holds[name];
    maybeLift();
  }
  function maybeLift() {
    if (lifted || !booted) return;
    for (var k in holds) return;   // still waiting for something
    lift();
  }
  function lift() {
    if (lifted) return;
    lifted = true;
    for (var k in holds) clearTimeout(holds[k]);
    holds = {};
    if (obs) { obs.disconnect(); obs = null; }
    checks = [];
    if (coverKind !== 'boot') return;
    // Not seen yet, or the page-to-page transition has only just begun: no need for a second fade.
    var quick = !painted || (vtStart && performance.now() - vtStart < 130);
    dropCover(quick);
    try { window.dispatchEvent(new Event('chowaniec-loader-done')); } catch (e) { /* ignore */ }
  }
  // Waits (with a time limit) until test() is true; looked at again whenever the page changes.
  function waitFor(name, ms, test) {
    if (test()) return;
    hold(name, ms);
    checks.push(function () { if (test()) release(name); });
  }
  var checkQueued = false;
  function runChecks() {
    checkQueued = false;
    checks.slice().forEach(function (fn) { fn(); });
  }
  function tailwindReady() {
    if (!window.tailwind) return true;   // this page doesn't use it (or it is still on its way: nothing to wait for)
    var all = document.querySelectorAll('style');
    for (var i = 0; i < all.length; i++) { if (all[i] !== st && all[i].textContent.indexOf('--tw-') >= 0) return true; }
    return false;
  }
  // <span data-cl-mark></span> anywhere in a page becomes a small copy of the chosen drawing (for in-page waits).
  function fillMarks() {
    var id = chosen();
    if (id === 'skeleton' || id === 'none') id = DEFAULT;
    document.querySelectorAll('[data-cl-mark]:empty').forEach(function (el) { el.classList.add('cl-mark'); el.innerHTML = markup(id); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fillMarks); else fillMarks();

  function afterDom() {
    if (lifted) return;
    // The tab bar: draw it now if /appnav.js is in, so it never pops in after the page.
    if (root.getAttribute('data-nav') === 'on') {
      try { if (window.ChowaniecNav) window.ChowaniecNav.refresh(); } catch (e) { /* appnav decides later */ }
      waitFor('nav', 700, function () {
        if (root.getAttribute('data-nav') !== 'on' || document.querySelector('.ch-nav')) return true;
        try { if (window.ChowaniecNav) { window.ChowaniecNav.refresh(); return true; } } catch (e) { return true; }
        return false;
      });
    }
    waitFor('tailwind', 1500, tailwindReady);
    // Signed out (the passcode box is up): no data is coming, so don't wait for any.
    var gated = !!document.getElementById('gate-passcode-modal');
    if (!gated) waitFor('data', 1400, function () {
      var all = document.querySelectorAll('[data-cl-pending]');
      for (var i = 0; i < all.length; i++) { if (all[i].getClientRects().length) return false; }   // still there and showing
      return true;
    });
    var sel = root.getAttribute('data-cl-wait');
    if (sel && !gated) waitFor('wait', 1400, function () { try { return !!document.querySelector(sel); } catch (e) { return true; } });
    try {
      if (document.fonts && document.fonts.status === 'loading') { hold('fonts', 300); document.fonts.ready.then(function () { release('fonts'); }); }
    } catch (e) { /* no font loading API */ }
    if (checks.length && window.MutationObserver) {
      obs = new MutationObserver(function () { if (!checkQueued) { checkQueued = true; setTimeout(runChecks, 0); } });
      obs.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
    }
    booted = true;
    maybeLift();
  }

  var bootable = document.readyState === 'loading' && !(window.matchMedia && window.matchMedia('print').matches);
  if (bootable) {
    var phase = 0;
    var t = Number(ssGet(SS_T));
    if (t && Date.now() - t < 9000) phase = Date.now() - t;   // the drawing was already showing on the page we came from
    ssSet(SS_T, null);
    makeCover('boot', { phase: phase, cont: phase > 0, wait: SHOW_AFTER });
    setTimeout(lift, HARD_CAP);
    // The tab bar script normally arrives late (added by /pwa.js). Fetch it right away instead.
    if (root.getAttribute('data-nav') === 'on' && !window.ChowaniecNav && !document.querySelector('script[src="/appnav.js"]')) {
      var nav = document.createElement('script');
      nav.src = '/appnav.js'; nav.async = true;
      (document.head || root).appendChild(nav);
    }
    // Page scripts set themselves up on DOMContentLoaded; look just after they have.
    document.addEventListener('DOMContentLoaded', function () { setTimeout(afterDom, 0); });
    window.addEventListener('pagereveal', function (e) {
      if (e.viewTransition) { vtStart = performance.now(); e.viewTransition.finished.then(function () { vtStart = 0; }, function () { vtStart = 0; }); }
    });
  } else {
    lifted = true;
    ssSet(SS_T, null);
  }

  // ---------- leaving: if the next page is slow, show the drawing over this one ----------
  var leaveTimer = 0, safety = 0;
  function pageLike(url) {
    try {
      var u = new URL(url, location.href);
      if (u.origin !== location.origin || !/^https?:$/.test(u.protocol)) return false;
      if (u.pathname.indexOf('/.netlify/') === 0) return false;
      if (/\.[a-z0-9]{2,5}$/i.test(u.pathname) && !/\.html?$/i.test(u.pathname)) return false;   // a file, not a page
      if (u.pathname === location.pathname && u.search === location.search && u.hash) return false; // same page, other anchor
      return true;
    } catch (e) { return false; }
  }
  function showLeaving() {
    if (cover) { if (coverKind === 'boot' && !lifted) ssSet(SS_T, String(Math.round(Date.now() - (performance.now() - startedAt)))); return; }
    makeCover('leave', { enter: true, wait: 0 });
    ssSet(SS_T, String(Date.now()));
    cover.addEventListener('pointerdown', function () { if (coverKind === 'leave') dropCover(false); });
    clearTimeout(safety);
    safety = setTimeout(function () { if (coverKind === 'leave') dropCover(false); }, 6000);
  }
  function arm(url) {
    if (leaveTimer || !pageLike(url)) return;
    var armedAt = Date.now();
    leaveTimer = setTimeout(function () {
      leaveTimer = 0;
      // A "leave this page?" question freezes timers; if the person stayed, there is nothing to load.
      if (Date.now() - armedAt > 900 || document.hidden) return;
      showLeaving();
    }, SHOW_AFTER);
  }
  function disarm() {
    clearTimeout(leaveTimer); leaveTimer = 0;
    clearTimeout(safety);
    if (coverKind === 'leave') dropCover(true);
  }
  if (window.navigation && typeof navigation.addEventListener === 'function') {
    navigation.addEventListener('navigate', function (e) {
      try {
        if (e.hashChange || e.downloadRequest != null || (e.destination && e.destination.sameDocument) || e.navigationType === 'reload') return;
        arm(e.destination.url);
      } catch (err) { /* ignore */ }
    });
    navigation.addEventListener('navigateerror', disarm);
  } else {
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      arm(a.href);
    });
  }
  // Back from the page cache: nothing is loading any more.
  window.addEventListener('pageshow', function (e) { if (e.persisted) { disarm(); if (cover) dropCover(true); } });

  // ---------- by hand ----------
  var manualTimer = 0;
  function show(opts) {
    opts = opts || {};
    clearTimeout(manualTimer);
    var go = function () { makeCover('manual', { enter: true, wait: 0, style: opts.style }); };
    if (opts.delay) manualTimer = setTimeout(go, opts.delay); else go();
  }
  function hide() {
    clearTimeout(manualTimer);
    if (coverKind === 'manual') dropCover(false);
  }

  // ---------- choosing a style ----------
  function set(id) {
    if (!VALID[id]) return Promise.resolve();
    var T = window.ChowaniecTheme;
    if (T && T.save) { var look = T.current(); look.loader = id; return T.save(look); }
    try { var l = JSON.parse(localStorage.getItem(LS_LOOK) || '{}') || {}; l.loader = id; localStorage.setItem(LS_LOOK, JSON.stringify(l)); } catch (e) { /* ignore */ }
    return Promise.resolve();
  }
  function mountPicker(host, opts) {
    if (!host) return null;
    opts = opts || {};
    var wrap = document.createElement('div');
    wrap.className = 'cl-pick';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', 'Loading animation');
    wrap.innerHTML = STYLES.map(function (s) {
      return '<button type="button" class="cl-tile" data-cl-style="' + s.id + '" aria-pressed="false" aria-label="' + s.name + ': ' + s.desc + '">' +
        '<span class="cl-mark">' + (s.id === 'none' ? '<span class="cl-dot"></span>' : markup(s.id)) + '</span><span>' + s.name + '</span></button>';
    }).join('');
    var paint = function () {
      var now = chosen();
      wrap.querySelectorAll('.cl-tile').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-cl-style') === now)); });
    };
    var previewTimer = 0;
    wrap.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.cl-tile');
      if (!b) return;
      var id = b.getAttribute('data-cl-style');
      var saved = set(id);
      paint();
      if (saved && saved.catch) saved.catch(function () { /* kept on this device; the next save sends it */ });
      if (opts.onChange) opts.onChange(id);
      // Show the real thing for a moment, so the choice is easy to judge.
      clearTimeout(previewTimer);
      show({ style: id });
      previewTimer = setTimeout(hide, id === 'none' ? 700 : 2300);
    });
    host.appendChild(wrap);
    paint();
    window.addEventListener('chowaniec-theme-synced', paint);
    window.addEventListener('chowaniec-theme-change', paint);
    return { refresh: paint };
  }

  window.ChowaniecLoader = {
    styles: function () { return STYLES.map(function (s) { return { id: s.id, name: s.name, desc: s.desc }; }); },
    get: chosen, set: set, markup: markup, show: show, hide: hide, hold: hold, release: release, mountPicker: mountPicker
  };
})();

// ---------- opening a chat from Messages: the row grows into the chat page, and shrinks back on the way out ----------
// Uses cross-document View Transitions (theme.css turns them on): the row and the chat page share the name
// "chat-card", their avatars "chat-av", so the browser morphs one into the other. Browsers without them just fade.
(function () {
  'use strict';
  if (!('onpageswap' in window) || !('onpagereveal' in window)) return;
  var LIST = /^\/messages\/?$/, CHAT = /^\/group\/?$/;
  function rel(u) { try { var x = new URL(u, location.href); return { path: x.pathname, room: x.searchParams.get('room') || '' }; } catch (e) { return null; } }
  function rowFor(room) {
    if (!room) return null;
    var all = document.querySelectorAll('a.dm-row[href*="room="]');
    for (var i = 0; i < all.length; i++) { var r = rel(all[i].getAttribute('href')); if (r && r.room === room && all[i].getClientRects().length) return all[i]; }
    return null;
  }
  function visible(el) { var r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }
  function name(pairs, vt) {
    pairs.forEach(function (p) { if (p[0]) p[0].style.viewTransitionName = p[1]; });
    var clear = function () { pairs.forEach(function (p) { if (p[0]) p[0].style.viewTransitionName = ''; }); };
    if (vt && vt.finished) vt.finished.then(clear, clear); else setTimeout(clear, 800);
  }
  function chatParts() { return [[document.getElementById('app-shell'), 'chat-card'], [document.getElementById('group-avatar'), 'chat-av']]; }
  function rowParts(row) { return [[row, 'chat-card'], [row.querySelector('.dm-av'), 'chat-av']]; }
  // leaving this page
  window.addEventListener('pageswap', function (e) {
    if (!e.viewTransition || !e.activation || !e.activation.entry) return;
    var to = rel(e.activation.entry.url);
    if (!to) return;
    if (LIST.test(location.pathname) && CHAT.test(to.path)) {
      var row = rowFor(to.room);
      if (row && visible(row)) name(rowParts(row), e.viewTransition);
    } else if (CHAT.test(location.pathname) && LIST.test(to.path)) {
      name(chatParts(), e.viewTransition);
    }
  });
  // arriving on this page
  window.addEventListener('pagereveal', function (e) {
    if (!e.viewTransition || !window.navigation || !navigation.activation || !navigation.activation.from) return;
    var from = rel(navigation.activation.from.url);
    if (!from) return;
    if (CHAT.test(location.pathname) && LIST.test(from.path)) {
      name(chatParts(), e.viewTransition);
    } else if (LIST.test(location.pathname) && CHAT.test(from.path)) {
      var row = rowFor(from.room);
      if (row && visible(row)) name(rowParts(row), e.viewTransition);
    }
  });
})();
