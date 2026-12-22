// Checks in with Gabriel's account controls (netlify/functions/account.mjs), loaded on every page by /pwa.js.
//   - tells the server how this phone is set up (installed? notifications on? text size?)
//   - shows the prompts Gabriel sends (install the app, turn on notifications, text size, a message)
//   - applies the text size Gabriel picked
//   - a trip account Gabriel switched off sees a friendly "switched off for now" screen
//   - "sign out everywhere" signs this phone out
//   - Gabriel's one-off commands: "fix my app" (fresh copy of everything) and "open this screen"
//   - the app's language (Polish for the trip accounts)
(function () {
  'use strict';
  if (location.protocol === 'file:' || /^\/signin(\/|$)/.test(location.pathname)) return;
  const user = window.getChowaniecUser && window.getChowaniecUser();
  if (!user || !user.key || user.name === 'Guest') return;

  const API = '/.netlify/functions/account';
  const PWA = () => window.ChowaniecPWA;
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }
  };

  function deviceId() {
    let id = ls.get('chowaniec_device_id');
    if (!id || !/^[a-z0-9-]{8,40}$/.test(id)) {
      id = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).toLowerCase().slice(0, 36);
      ls.set('chowaniec_device_id', id);
    }
    return id;
  }
  // Older sign-ins didn't record when they happened: count from now.
  if (!ls.get('chowaniec_signed_in_at')) ls.set('chowaniec_signed_in_at', String(Date.now()));

  function browserName() {
    const ua = navigator.userAgent || '';
    if (/SamsungBrowser/.test(ua)) return 'Samsung Internet';
    if (/CriOS|Chrome/.test(ua) && !/Edg/.test(ua)) return 'Chrome';
    if (/FxiOS|Firefox/.test(ua)) return 'Firefox';
    if (/Edg/.test(ua)) return 'Edge';
    if (/Safari/.test(ua)) return 'Safari';
    return 'Browser';
  }

  async function describe() {
    const pwa = PWA();
    let push = 'unsupported';
    try { push = pwa ? await pwa.pushStatus() : 'unsupported'; } catch (e) { push = 'error'; }
    return {
      id: deviceId(),
      platform: pwa ? pwa.platform() : 'desktop',
      browser: browserName(),
      standalone: pwa ? pwa.isStandalone() : false,
      notifications: 'Notification' in window ? Notification.permission : 'unsupported',
      push,
      textSize: ls.get('chowaniec_textsize') || 'normal',
      page: location.pathname
    };
  }

  async function post(body) {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Chowaniec-Key': user.key },
      body: JSON.stringify(body),
      cache: 'no-store'
    });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  }

  // ---------- styles ----------
  function css() {
    if (document.getElementById('ch-acct-style')) return;
    const s = document.createElement('style');
    s.id = 'ch-acct-style';
    s.textContent = `
#ch-acct{position:fixed;inset:0;z-index:10050;display:flex;align-items:flex-end;justify-content:center;background:rgba(10,10,14,.5);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  font-family:var(--ch-font-ui,Outfit,system-ui,sans-serif);color:var(--ch-text,#111);animation:chAcctFade .25s ease}
#ch-acct.full{align-items:center;background:var(--page-bg,var(--ch-bg,#fafafa))}
#ch-acct .box{width:100%;max-width:520px;max-height:92vh;overflow:auto;background:var(--ch-surface,#fff);border-radius:28px 28px 0 0;padding:26px 22px calc(env(safe-area-inset-bottom,0px) + 22px);
  box-shadow:0 -20px 60px rgba(0,0,0,.25);animation:chAcctUp .35s cubic-bezier(.2,.9,.3,1.05)}
#ch-acct.full .box{border-radius:28px;box-shadow:none;background:transparent;text-align:center}
#ch-acct .from{display:inline-flex;align-items:center;gap:8px;font-weight:600;font-size:calc(14px * var(--ts,1));color:var(--ch-muted,#666);margin-bottom:12px}
#ch-acct .from i{width:28px;height:28px;border-radius:50%;background:var(--ch-accent,#111);color:var(--ch-accent-ink,#fff);display:inline-flex;align-items:center;justify-content:center;font-style:normal;font-weight:700;font-size:13px}
#ch-acct .ic{width:64px;height:64px;border-radius:20px;background:var(--ch-accent,#111);color:var(--ch-accent-ink,#fff);display:flex;align-items:center;justify-content:center;margin:0 0 16px}
#ch-acct.full .ic{margin:0 auto 18px}
#ch-acct h2{font:400 calc(28px * var(--ts,1))/1.2 var(--ch-font-display,Georgia,serif);margin:0 0 10px;letter-spacing:-.01em}
#ch-acct p{font-size:calc(17px * var(--ts,1));line-height:1.5;color:var(--ch-text-2,#333);margin:0 0 14px;white-space:pre-wrap}
#ch-acct ol{margin:4px 0 18px;padding:0;list-style:none;counter-reset:s}
#ch-acct ol li{counter-increment:s;display:flex;gap:12px;align-items:flex-start;font-size:calc(17px * var(--ts,1));line-height:1.45;padding:10px 0;border-top:1px solid var(--ch-line,#eee)}
#ch-acct ol li:first-child{border-top:0}
#ch-acct ol li::before{content:counter(s);flex:none;width:30px;height:30px;border-radius:50%;background:var(--ch-surface-2,#f1f1f3);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px}
#ch-acct ol svg{vertical-align:-5px}
#ch-acct .btns{display:flex;flex-direction:column;gap:10px;margin-top:6px}
#ch-acct button{min-height:56px;border-radius:999px;border:0;cursor:pointer;font:600 calc(18px * var(--ts,1))/1.2 var(--ch-font-ui,system-ui);padding:0 22px;-webkit-tap-highlight-color:transparent}
#ch-acct .primary{background:var(--ch-accent,#111);color:var(--ch-accent-ink,#fff)}
#ch-acct .ghost{background:var(--ch-surface-2,#f1f1f3);color:var(--ch-text,#111)}
#ch-acct .note{font-size:calc(15px * var(--ts,1));color:var(--ch-muted,#666);margin-top:10px}
#ch-acct .ok{color:#15803d;font-weight:600}
#ch-acct .sizes{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:6px 0 16px}
#ch-acct .sizes button{min-height:84px;border-radius:20px;background:var(--ch-surface-2,#f1f1f3);color:var(--ch-text,#111);border:2px solid transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:15px;font-weight:500}
#ch-acct .sizes button b{font-family:var(--ch-font-display,Georgia,serif);font-weight:600}
#ch-acct .sizes button[aria-pressed=true]{border-color:var(--ch-accent,#111)}
#ch-acct-note{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 14px);transform:translateX(-50%);z-index:10040;display:flex;align-items:center;gap:10px;
  background:var(--ch-accent,#111);color:var(--ch-accent-ink,#fff);border-radius:999px;padding:10px 18px 10px 10px;box-shadow:0 10px 30px rgba(0,0,0,.25);
  font:600 calc(16px * var(--ts,1))/1.2 var(--ch-font-ui,system-ui);animation:chAcctUp .35s ease;transition:opacity .35s,transform .35s;max-width:calc(100vw - 32px)}
#ch-acct-note i{width:30px;height:30px;border-radius:50%;background:rgba(255,255,255,.2);display:inline-flex;align-items:center;justify-content:center;font-style:normal;flex:none}
#ch-acct-note.out{opacity:0;transform:translate(-50%,-10px)}
@keyframes chAcctFade{from{opacity:0}}
@keyframes chAcctUp{from{transform:translateY(40px);opacity:0}}`;
    document.head.appendChild(s);
  }

  const svg = (d, size) => `<svg width="${size || 30}" height="${size || 30}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    install: '<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M12 7v7M9 11l3 3 3-3M10 18h4"/>',
    notifications: '<path d="M10.3 21a2 2 0 0 0 3.4 0M3.3 15.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3"/>',
    textsize: '<path d="M4 7V5h10v2M9 5v14M7 19h4M14 13v-2h7v2M17.5 11v8M16 19h3"/>',
    message: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.2-4.4A8 8 0 1 1 21 12Z"/>',
    pause: '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>',
    refresh: '<path d="M21 12a9 9 0 0 0-15-6.7L3 8M3 3v5h5M3 12a9 9 0 0 0 15 6.7l3-2.7M21 21v-5h-5"/>',
    share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/>',
    plusbox: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/>',
    dots: '<circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/>'
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function open(html, full) {
    css();
    close();
    const el = document.createElement('div');
    el.id = 'ch-acct';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    if (full) el.className = 'full';
    el.innerHTML = `<div class="box">${html}</div>`;
    document.body.appendChild(el);
    return el;
  }
  function close() { const el = document.getElementById('ch-acct'); if (el) el.remove(); }
  const from = '<div class="from"><i>G</i>From Gabriel</div>';

  // ---------- switched off ----------
  function showPaused() {
    if (document.getElementById('ch-acct') && document.getElementById('ch-acct').dataset.kind === 'paused') return;
    const el = open(`<div class="ic">${svg(ICON.pause, 32)}</div>
      <h2>Your account is switched off for now</h2>
      <p>Gabriel will switch it on once everyone is ready. You don\u2019t need to do anything. This screen will go away by itself.</p>
      <div class="btns"><button class="ghost" data-a="retry">Check again</button></div>`, true);
    el.dataset.kind = 'paused';
    el.querySelector('[data-a=retry]').onclick = () => checkin(true);
  }

  // ---------- prompts ----------
  let showing = null;
  const queue = [];
  const seen = new Set();

  async function finish(p, status) {
    showing = null;
    close();
    try { await post({ action: 'prompt', id: p.id, status }); } catch (e) { /* the next check-in shows it again */ seen.delete(p.id); }
    next();
  }
  // "Later" hides a prompt for 30 minutes (on every page), then it comes back.
  const snoozeKey = (p) => 'chowaniec_prompt_later_' + p.id;
  function later(p) {
    ls.set(snoozeKey(p), String(Date.now() + 30 * 60 * 1000));
    showing = null;
    close();
    seen.delete(p.id);
    next();
  }
  function next() {
    if (showing || !queue.length) return;
    const p = queue.shift();
    showing = p;
    render(p).catch(() => { showing = null; });
  }

  function installSteps() {
    const pwa = PWA();
    if (pwa.platform() === 'ios') {
      return `<ol>
        <li><span>Open this page in <b>Safari</b> (the blue compass).</span></li>
        <li><span>Tap <b>Share</b> ${svg(ICON.share, 22)} at the bottom of the screen. On newer iPhones, tap <b>\u2022\u2022\u2022</b> first.</span></li>
        <li><span>Scroll down and tap <b>Add to Home Screen</b> ${svg(ICON.plusbox, 22)}.</span></li>
        <li><span>Tap <b>Add</b> in the top right corner.</span></li>
        <li><span>Open <b>Chowaniec</b> from your home screen. Always use that icon from now on.</span></li></ol>`;
    }
    return `<ol>
      <li><span>Open this page in <b>Chrome</b>.</span></li>
      <li><span>Tap the three dots ${svg(ICON.dots, 22)} in the top right corner.</span></li>
      <li><span>Tap <b>Install app</b> (or <b>Add to Home screen</b>), then <b>Install</b>.</span></li>
      <li><span>Open <b>Chowaniec</b> from your home screen. Always use that icon from now on.</span></li></ol>`;
  }

  async function render(p) {
    const pwa = PWA();
    if (p.type === 'install') {
      if (pwa && pwa.isStandalone()) return finish(p, 'done');
      const canPrompt = pwa && pwa.canPromptInstall();
      const el = open(`${from}<div class="ic">${svg(ICON.install)}</div><h2>Install the Chowaniec app</h2>
        <p>It puts Chowaniec on your home screen like a normal app, so it\u2019s always one tap away.</p>
        ${canPrompt ? '' : installSteps()}
        <div class="btns">${canPrompt ? '<button class="primary" data-a="install">Install now</button>' : '<button class="primary" data-a="done">I did it</button>'}
        <button class="ghost" data-a="later">Later</button></div><div class="note" data-note hidden></div>`);
      el.querySelector('[data-a=later]').onclick = () => later(p);
      const done = el.querySelector('[data-a=done]');
      if (done) done.onclick = () => finish(p, 'done');
      const inst = el.querySelector('[data-a=install]');
      if (inst) inst.onclick = async () => {
        const outcome = await pwa.promptInstall();
        if (outcome === 'accepted') finish(p, 'done');
      };
      return;
    }
    if (p.type === 'notifications') {
      const status = pwa ? await pwa.pushStatus() : 'unsupported';
      if (status === 'enabled') return finish(p, 'done');
      let body = '<p>Then you\u2019ll hear about new messages and calls from the family, even when the app is closed.</p>';
      let btn = '<button class="primary" data-a="on">Turn on notifications</button>';
      if (status === 'needs-install') {
        body = `<p>On iPhone, notifications only work in the installed app. Install it first:</p>${installSteps()}<p>Then open it from your home screen and you\u2019ll see this again.</p>`;
        btn = '';
      } else if (status === 'denied') {
        body = pwa.platform() === 'ios'
          ? '<p>Notifications are blocked. Open the iPhone <b>Settings</b> app, tap <b>Notifications</b>, tap <b>Chowaniec</b>, and turn on <b>Allow Notifications</b>. Then come back here.</p>'
          : '<p>Notifications are blocked. Press and hold the Chowaniec icon, tap <b>App info</b>, tap <b>Notifications</b> and switch them on. Then come back here.</p>';
        btn = '<button class="primary" data-a="recheck">I turned them on</button>';
      }
      const el = open(`${from}<div class="ic">${svg(ICON.notifications)}</div><h2>Turn on notifications</h2>${body}
        <div class="btns">${btn}<button class="ghost" data-a="later">Later</button></div><div class="note" data-note hidden></div>`);
      const note = el.querySelector('[data-note]');
      el.querySelector('[data-a=later]').onclick = () => later(p);
      const on = el.querySelector('[data-a=on]');
      if (on) on.onclick = async () => {
        on.disabled = true;
        note.hidden = false;
        note.textContent = 'When your phone asks, tap Allow.';
        const r = await pwa.enablePush();
        if (r === 'enabled') {
          note.innerHTML = '<span class="ok">Done! Notifications are on.</span>';
          setTimeout(() => finish(p, 'done'), 1400);
        } else {
          on.disabled = false;
          note.textContent = r === 'denied' ? 'Your phone blocked notifications. Ask Gabriel to help you switch them back on.' : 'That didn\u2019t work. Try again in a moment.';
        }
      };
      const re = el.querySelector('[data-a=recheck]');
      if (re) re.onclick = async () => {
        if ((await pwa.pushStatus()) !== 'denied') { showing = null; close(); queue.unshift(p); next(); }
        else { note.hidden = false; note.textContent = 'They still look blocked. Follow the steps above, then try again.'; }
      };
      return;
    }
    if (p.type === 'textsize') {
      const cur = ls.get('chowaniec_textsize') || 'normal';
      const sizes = [['normal', 'Normal', 18], ['large', 'Large', 21], ['xl', 'Extra large', 24], ['huge', 'Huge', 28]];
      const el = open(`${from}<div class="ic">${svg(ICON.textsize)}</div><h2>How big should the text be?</h2>
        <p>Pick what\u2019s easiest to read. You can change it any time in Settings.</p>
        <div class="sizes">${sizes.map(([k, l, px]) => `<button data-size="${k}" aria-pressed="${k === cur}"><b style="font-size:${px}px">Aa</b>${l}</button>`).join('')}</div>
        <div class="btns"><button class="primary" data-a="ok">Continue</button></div>`);
      el.querySelector('.sizes').onclick = (e) => {
        const b = e.target.closest('[data-size]');
        if (!b) return;
        setTextSize(b.dataset.size);
        el.querySelectorAll('[data-size]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      };
      el.querySelector('[data-a=ok]').onclick = () => finish(p, 'done');
      return;
    }
    if (p.type === 'message') {
      const el = open(`${from}<div class="ic">${svg(ICON.message)}</div><h2>A message from Gabriel</h2><p>${esc(p.text)}</p>
        <div class="btns"><button class="primary" data-a="ok">OK</button></div>`);
      el.querySelector('[data-a=ok]').onclick = () => finish(p, 'done');
      return;
    }
    showing = null;
  }

  // ---------- Gabriel's commands ----------
  const ranCommands = new Set();
  async function shellVersion() {
    try {
      const keys = await caches.keys();
      const k = keys.find((x) => /^chowaniec-shell-/.test(x));
      return k ? k.replace('chowaniec-shell-', '') : '';
    } catch (e) { return ''; }
  }
  function deviceName(d) {
    const p = { ios: 'iPhone', android: 'Android', desktop: 'Computer' }[d.platform] || 'Phone';
    return p + ' \u00b7 ' + d.browser + (d.standalone ? ' (app)' : '');
  }
  async function runCommand(c) {
    if (ranCommands.has(c.id)) return;
    ranCommands.add(c.id);
    const d = await describe();
    if (c.type === 'open') {
      try { await post({ action: 'command', id: c.id, report: { device: deviceName(d), version: await shellVersion(), notifications: d.notifications, push: d.push } }); } catch (e) { /* it runs again next time */ ranCommands.delete(c.id); return; }
      try { sessionStorage.setItem('chowaniec_opened_by', 'Gabriel'); } catch (e) { /* ignore */ }
      const here = location.pathname + location.search;
      if (here === c.url) openedNote(); else location.href = c.url;
      return;
    }
    if (c.type === 'fix') {
      open(`<div class="ic">${svg(ICON.refresh, 32)}</div><h2>Updating your app\u2026</h2><p>Gabriel refreshed your app</p>`, true);
      const version = await shellVersion();
      let cleared = 0;
      try { for (const k of await caches.keys()) { await caches.delete(k); cleared += 1; } } catch (e) { /* no caches */ }
      try {
        // Saved copies of pages and chats (never unsent messages: those stay in the outbox).
        Object.keys(localStorage).filter((k) => /^chowaniec_(chatcache_|saved_|home_v1|dmcache|msgs_cache)/.test(k)).forEach((k) => { localStorage.removeItem(k); cleared += 1; });
      } catch (e) { /* storage blocked */ }
      try { if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch (e) { /* ignore */ }
      try { await post({ action: 'command', id: c.id, report: { device: deviceName(d), version, notifications: d.notifications, push: d.push, cleared } }); } catch (e) { /* reported as not done; it runs again */ }
      setTimeout(() => location.reload(), 900);
    }
  }
  function openedNote() {
    let who = '';
    try { who = sessionStorage.getItem('chowaniec_opened_by') || ''; sessionStorage.removeItem('chowaniec_opened_by'); } catch (e) { /* ignore */ }
    if (!who) return;
    css();
    const el = document.createElement('div');
    el.id = 'ch-acct-note';
    el.setAttribute('role', 'status');
    el.innerHTML = `<i>G</i><span>Gabriel opened this for you</span>`;
    document.body.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 4500);
  }

  function setTextSize(size) {
    ls.set('chowaniec_textsize', size);
    if (window.ChowaniecTextSize) window.ChowaniecTextSize.apply();
  }

  // ---------- check in ----------
  let wasPaused = false;
  let busy = false;
  async function checkin(force) {
    if (busy || (!force && document.visibilityState === 'hidden')) return;
    busy = true;
    try {
      const data = await post({ action: 'checkin', device: await describe(), signedInAt: Number(ls.get('chowaniec_signed_in_at')) || 0 });
      if (data.signOut) {
        if (window.clearChowaniecSession) window.clearChowaniecSession();
        ls.set('chowaniec_signed_in_at', '');
        location.replace('/signin/');
        return;
      }
      if (data.paused) { wasPaused = true; showPaused(); return; }
      if (wasPaused) { wasPaused = false; close(); location.reload(); return; }
      if (Array.isArray(data.hidden)) {
        const list = JSON.stringify(data.hidden.slice().sort());
        if (list !== ls.get('chowaniec_hidden')) {
          ls.set('chowaniec_hidden', list);
          window.dispatchEvent(new CustomEvent('chowaniec-hidden-changed'));
        }
      }
      const ts = data.remote && data.remote.textSize;
      if (ts && ts.v > (Number(ls.get('chowaniec_textsize_v')) || 0)) {
        ls.set('chowaniec_textsize_v', String(ts.v));
        setTextSize(ts.value);
      }
      const lang = data.remote && data.remote.language;
      if (user.limited && lang && lang.v > (Number(ls.get('chowaniec_lang_v')) || 0)) {
        ls.set('chowaniec_lang_v', String(lang.v));
        if ((ls.get('chowaniec_lang') || 'en') !== lang.value) { ls.set('chowaniec_lang', lang.value); location.reload(); return; }
      }
      for (const c of data.commands || []) await runCommand(c);
      for (const p of data.prompts || []) {
        if (seen.has(p.id) || Date.now() < (Number(ls.get(snoozeKey(p))) || 0)) continue;
        seen.add(p.id);
        queue.push(p);
      }
      next();
    } catch (e) {
      // offline or the server is busy: try again on the next check-in
    } finally {
      busy = false;
    }
  }

  window.ChowaniecAccount = { checkin: () => checkin(true) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openedNote); else openedNote();
  const start = () => setTimeout(() => checkin(true), 900);
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
  setInterval(() => checkin(false), 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkin(false); });
  window.addEventListener('chowaniec-pwa-change', () => setTimeout(() => checkin(true), 500));
  // The other parts of the app see a 403 { paused } from the server: show the screen straight away.
  window.addEventListener('chowaniec-paused', () => { wasPaused = true; showPaused(); });
})();
