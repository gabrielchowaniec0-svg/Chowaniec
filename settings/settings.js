// Shared bits for the Settings pages: sign-in check, API helper, toast.
(function () {
  'use strict';
  const S = {};
  S.user = () => (window.getChowaniecUser ? window.getChowaniecUser() : null);
  S.esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  S.$ = (id) => document.getElementById(id);

  S.api = async function (path, options) {
    const user = S.user();
    const opts = Object.assign({ credentials: 'same-origin', cache: 'no-store' }, options || {});
    opts.headers = Object.assign({ 'X-Chowaniec-Key': (user && user.key) || '' }, opts.headers || {});
    if (opts.body && typeof opts.body !== 'string') {
      opts.body = JSON.stringify(opts.body);
      opts.headers['Content-Type'] = 'application/json';
    }
    // { offline: true } keeps the last answer on this device and hands it back (with savedAt) when there is no connection.
    const keep = opts.offline && user ? 'chowaniec_saved_' + String(user.name || '').toLowerCase() + '_' + path : '';
    delete opts.offline;
    let res;
    try { res = await fetch(path, opts); } catch (e) {
      if (keep) {
        try {
          const old = JSON.parse(localStorage.getItem(keep) || 'null');
          if (old && old.data) { S.savedNote(old.at); return Object.assign(old.data, { savedAt: old.at }); }
        } catch (x) { /* nothing usable saved */ }
      }
      throw Object.assign(new Error('Could not reach the server. Check your connection.'), { offline: true });
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status });
    if (keep) {
      try { localStorage.setItem(keep, JSON.stringify({ at: Date.now(), data })); } catch (e) { /* storage full */ }
      S.savedNote(0);
    }
    return data;
  };
  // The calm "you're offline, this is a saved copy" line at the top of a page (0 takes it away).
  S.savedNote = function (at) {
    let el = document.getElementById('saved-note');
    if (!at) { if (el) el.remove(); return; }
    const main = document.getElementById('main') || document.querySelector('main');
    if (!main) return;
    if (!el) {
      el = document.createElement('div');
      el.id = 'saved-note'; el.className = 'ch-banner ch-banner--warn'; el.setAttribute('role', 'status');
      el.style.margin = '12px auto'; el.style.width = 'calc(100% - 32px)'; el.style.maxWidth = '760px';
      main.parentNode.insertBefore(el, main);
    }
    el.textContent = 'You’re offline. This is the copy saved on ' + new Date(at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) + '. Changes will work again once you’re back online.';
  };

  let toastTimer = null;
  S.toast = function (text, bad) {
    let el = S.$('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.className = 'toast' + (bad ? ' bad' : '');
    el.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  };

  // Runs `start` once the person is signed in (the shared passcode box handles signing in).
  S.whenSignedIn = function (start) {
    let started = false;
    const go = () => { if (!started && window.isAppAuthorized && window.isAppAuthorized()) { started = true; start(); } };
    window.initializeProtectedContent = go;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
    else go();
  };

  window.ChowaniecSettings = S;
})();
