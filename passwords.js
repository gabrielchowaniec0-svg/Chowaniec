// Passcodes are stored as SHA-256 hashes so they can't be read from page source.
// To add a passcode, hash it (e.g. `printf %s 'newcode' | sha256sum`) and add an entry.
// `host: true` grants host (Director) priority in Chowaniec Meet.
// `limited: true` is a vacation account: it can only use the "Dominican Republic" chat, direct messages
// and calls (the server enforces this in netlify/lib/auth.mjs).
// This file is also used by the server (netlify/lib/credentials.mjs).
const CHOWANIEC_PASSCODE_HASHES = {
  '36af96d4beb0c64a1b5035398e5cb28fb2184a4dad56e7d48d54ba5337d04443': { name: 'Gabriel', host: true },
  '00096bec10e72967b2dd17c8f6483841a1de2675d972f572f8ca41b2b7867a3f': { name: 'Liliana', host: false },
  '67c6bc8bef67c7c78dc5f5e23afc08ec1ea8e93f3f8b601cb6269427105456d3': { name: 'Victoria', host: true },
  '152302fe54354121d6badc400637c3871e7ae994946de748e2991671544b42ca': { name: 'Amelia', host: false },
  '0d63a26561291d7cebf51511ef1c6d39048fd78a946a2c63f238bceb5e5b2caf': { name: 'Emilia', host: false },
  'da9342ae5c97d5ad2a70a7dc38356b79716fbe9a6e28d56b6ac8607213dd70c4': { name: 'Nicole', host: true },
  'f3eaa018cb0b45c2842eb63273ff3afc2c262757f9e197b0ab0eb7457cf095b9': { name: 'Sabina', host: false, limited: true },
  'ca330445eb1e4ab9e9ab1d14c4d852ed5e8cf1ac87ee658fc1eb23675d236854': { name: 'Jerzy', host: false, limited: true },
  '22b799a12866c5da6836b35977fe1ea54c7fbebf495d0f96a93db3ce621d5212': { name: 'Ela', host: false, limited: true },
  '1b18e209b9498aa74d6bab3fe5769b5a15911d60aea4e45b87f0bc73fd2b4b73': { name: 'Robert', host: false, limited: true },
  'd22960ef32dd2b56ebdf0da3acde7ef46542579275473288628b7182c11b4798': { name: 'Guest', host: false }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PASSCODE_HASHES: CHOWANIEC_PASSCODE_HASHES };
}

if (typeof window !== 'undefined') {
  window.CHOWANIEC_CONFIG = { PASSCODE_HASHES: CHOWANIEC_PASSCODE_HASHES };

  (function () {
    // Pure-JS SHA-256, used when crypto.subtle is unavailable (e.g. opened via file://).
    function sha256Fallback(str) {
      const bytes = new TextEncoder().encode(str);
      const K = [];
      const H = [];
      let n = 2;
      const isPrime = (x) => { for (let i = 2; i * i <= x; i++) if (x % i === 0) return false; return true; };
      const frac = (x) => ((x - Math.floor(x)) * 0x100000000) | 0;
      while (K.length < 64) {
        if (isPrime(n)) {
          if (H.length < 8) H.push(frac(Math.pow(n, 1 / 2)));
          K.push(frac(Math.pow(n, 1 / 3)));
        }
        n++;
      }

      const len = bytes.length;
      const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
      padded.set(bytes);
      padded[len] = 0x80;
      const view = new DataView(padded.buffer);
      view.setUint32(padded.length - 4, len * 8);
      view.setUint32(padded.length - 8, Math.floor(len / 0x20000000));

      const rotr = (x, r) => (x >>> r) | (x << (32 - r));
      const w = new Array(64);
      for (let off = 0; off < padded.length; off += 64) {
        for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
        for (let i = 16; i < 64; i++) {
          const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
          const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        let [a, b, c, d, e, f, g, h] = H;
        for (let i = 0; i < 64; i++) {
          const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
          const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
          h = g; g = f; f = e; e = (d + t1) | 0;
          d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
        H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
      }
      return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
    }

    async function sha256Hex(str) {
      if (window.crypto && window.crypto.subtle) {
        const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
        return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
      }
      return sha256Fallback(str);
    }

    // Resolves to { name, host } for a valid passcode, or null.
    // Checks a passcode with the server (people can choose their own passcode, so the list above isn't the whole story).
    // `name` (optional) is who is signing in. Returns the user ({ key, name, host, limited, firstTime }),
    // null for a wrong passcode, or { error } when the server says no for another reason (too many tries, switched off).
    // Without a connection it falls back to the original passcodes.
    window.checkChowaniecPasscode = async function (passcode, name) {
      if (location.protocol !== 'file:') {
        try {
          const res = await fetch('/.netlify/functions/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'signin', passcode, name: name || undefined }),
            cache: 'no-store'
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.key && data.user) return Object.assign({ key: data.key, firstTime: !!data.firstTime, custom: !!data.custom }, data.user);
          if (res.status === 401) return null;
          if (data.error) return { error: data.error, paused: !!data.paused };
        } catch (e) {
          // offline: use the original passcodes below
        }
      }
      const hashes = window.CHOWANIEC_CONFIG.PASSCODE_HASHES;
      const hash = await sha256Hex(passcode);
      const hit = Object.prototype.hasOwnProperty.call(hashes, hash) ? Object.assign({ key: hash }, hashes[hash]) : null;
      return hit && (!name || hit.name === name) ? hit : null;
    };

    const AUTH_COOKIE = 'chowaniec_auth';
    const AUTH_COOKIE_MAX_AGE = 180 * 24 * 60 * 60;

    function readAuthCookie() {
      const match = document.cookie.match(/(?:^|;\s*)chowaniec_auth=([0-9a-f]{64})(?:;|$)/);
      return match ? match[1] : null;
    }

    function writeAuthCookie(key, maxAge) {
      const secure = window.location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${AUTH_COOKIE}=${key || ''}; Max-Age=${maxAge}; Path=/; SameSite=Lax${secure}`;
    }

    // Sign-in keys that aren't an original passcode's hash (a chosen passcode, Face ID or fingerprint) are
    // remembered here too, so the app knows who they belong to after it is closed.
    const ACCOUNT_KEY = 'chowaniec_account';
    const plainUser = (u) => ({ key: u.key, name: u.name, host: !!u.host, limited: !!u.limited });
    function rememberedAccount(key) {
      try {
        const a = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
        return a && a.key === key && a.name ? a : null;
      } catch (e) { return null; }
    }

    window.setChowaniecSession = function (user) {
      // Polish is only for the trip accounts; their language comes with the sign-in (and Gabriel can change it later).
      try {
        if (!user || !user.limited) localStorage.removeItem('chowaniec_lang');
        else if (user.lang === 'pl' || user.lang === 'en') localStorage.setItem('chowaniec_lang', user.lang);
        if (localStorage.getItem('chowaniec_lang') === 'pl' && !window.ChowaniecI18n && document.head) {
          const tag = document.createElement('script');
          tag.src = '/i18n.js';
          document.head.appendChild(tag);
        }
      } catch (e) { /* storage blocked */ }
      user = plainUser(user);
      sessionStorage.setItem('chowaniec_authenticated', 'true');
      sessionStorage.setItem('chowaniec_user', JSON.stringify(user));
      try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(user)); } catch (e) { /* storage blocked */ }
      if (user && user.key) writeAuthCookie(user.key, AUTH_COOKIE_MAX_AGE);
      try { localStorage.setItem('chowaniec_signed_in_at', String(Date.now())); } catch (e) { /* storage blocked */ }
    };

    window.clearChowaniecSession = function () {
      // A chosen-passcode or Face ID sign-in is ended on the server too.
      try {
        const current = JSON.parse(sessionStorage.getItem('chowaniec_user') || 'null');
        if (current && current.key && !Object.prototype.hasOwnProperty.call(CHOWANIEC_PASSCODE_HASHES, current.key) && location.protocol !== 'file:') {
          fetch('/.netlify/functions/auth', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Chowaniec-Key': current.key }, body: JSON.stringify({ action: 'signout' }) }).catch(() => {});
        }
      } catch (e) { /* ignore */ }
      try { localStorage.removeItem(ACCOUNT_KEY); } catch (e) { /* ignore */ }
      sessionStorage.removeItem('chowaniec_authenticated');
      sessionStorage.removeItem('chowaniec_user');
      writeAuthCookie('', 0);
    };

    // The family (not the shared Guest passcode). Vacation accounts (`limited`) are left out
    // unless `includeLimited` is true, e.g. for @mentions in the vacation chat.
    // Trip accounts Gabriel has switched off are never listed (the app learns the list when it checks in;
    // until then every trip account counts as switched off, which is how they start).
    window.chowaniecHidden = function () {
      try {
        const list = JSON.parse(localStorage.getItem('chowaniec_hidden') || 'null');
        if (Array.isArray(list)) return list;
      } catch (e) { /* ignore */ }
      return Object.values(CHOWANIEC_PASSCODE_HASHES).filter((u) => u.limited).map((u) => u.name);
    };
    window.chowaniecPeople = function (includeLimited) {
      const hidden = includeLimited ? window.chowaniecHidden() : [];
      const names = Object.values(CHOWANIEC_PASSCODE_HASHES)
        .filter((u) => u.name !== 'Guest' && (includeLimited || !u.limited) && !hidden.includes(u.name)).map((u) => u.name);
      return [...new Set(names)];
    };

    // Each account once, in the order above, for the sign-in page's name buttons.
    window.chowaniecAccounts = function () {
      const seen = new Set();
      return Object.values(CHOWANIEC_PASSCODE_HASHES).filter((u) => !seen.has(u.name) && seen.add(u.name))
        .map((u) => ({ name: u.name, host: !!u.host, limited: !!u.limited }));
    };

    // Restore a remembered sign-in before the page's own auth checks run.
    (function restoreRememberedSession() {
      try {
        if (sessionStorage.getItem('chowaniec_authenticated') === 'true') {
          // Older sessions predate the cookie; remember them from now on.
          const current = JSON.parse(sessionStorage.getItem('chowaniec_user') || 'null');
          if (current && current.key && !readAuthCookie()) writeAuthCookie(current.key, AUTH_COOKIE_MAX_AGE);
          return;
        }
        const key = readAuthCookie();
        if (!key) return;
        let restored = null;
        if (Object.prototype.hasOwnProperty.call(CHOWANIEC_PASSCODE_HASHES, key)) restored = Object.assign({ key }, CHOWANIEC_PASSCODE_HASHES[key]);
        else restored = rememberedAccount(key);
        if (!restored) {
          writeAuthCookie('', 0);
          return;
        }
        sessionStorage.setItem('chowaniec_authenticated', 'true');
        sessionStorage.setItem('chowaniec_user', JSON.stringify(restored));
        // Refresh the expiry so regular visitors stay signed in.
        writeAuthCookie(key, AUTH_COOKIE_MAX_AGE);
      } catch (e) {
        // Storage blocked: fall back to signing in each visit.
      }
    })();

    window.getChowaniecUser = function () {
      try {
        const user = JSON.parse(sessionStorage.getItem('chowaniec_user'));
        // Always take the account details from the list above (they may have changed since sign-in).
        if (user && user.key && Object.prototype.hasOwnProperty.call(CHOWANIEC_PASSCODE_HASHES, user.key)) {
          return Object.assign({ key: user.key }, CHOWANIEC_PASSCODE_HASHES[user.key]);
        }
        return user;
      } catch (e) {
        return null;
      }
    };

    // Vacation accounts only have the trip chat, their direct messages, calls and settings:
    // any other page sends them to the trip chat. (The server enforces the same rule.)
    window.CHOWANIEC_LIMITED_HOME = '/group/?room=vacation';
    (function keepLimitedInTheirPages() {
      const user = window.getChowaniecUser();
      if (!user || !user.limited || location.protocol === 'file:') return;
      const p = location.pathname;
      const ok = /^\/(group|messages|settings|signin|get-the-app)(\/|$)/.test(p) || /^\/offline/.test(p) ||
        (/^\/meet(\/|$)/.test(p) && /[?&]call=/.test(location.search));
      if (!ok) location.replace(window.CHOWANIEC_LIMITED_HOME);
    })();
  })();
}
