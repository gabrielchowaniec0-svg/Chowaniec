// "Idea or problem?" — a small sheet on every page for sending Gabriel an idea, a problem, or something you love,
// with an optional screenshot of the page you're on. Loaded on demand by appnav.js (ChowaniecFeedback.open()).
// Sends to /.netlify/functions/feedback, which files it as a checklist line in Gabriel's "Feedback inbox" note.
(function () {
  'use strict';
  if (window.ChowaniecFeedback) return;
  const H2C = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  const user = () => (window.getChowaniecUser && window.getChowaniecUser()) || null;
  const icon = (n, s) => (window.ChowaniecUI && window.ChowaniecUI.icon ? window.ChowaniecUI.icon(n, s || 18) : '');
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const css = `
  #fb-root{position:fixed;inset:0;z-index:2100;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.45);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);opacity:0;transition:opacity .25s ease}
  #fb-root.in{opacity:1}
  #fb-card{width:min(520px,100%);max-height:92dvh;overflow-y:auto;background:var(--surface,var(--bg,#fff));color:var(--text,var(--fg,#111));border-radius:26px 26px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -12px 50px rgba(0,0,0,.3);transform:translateY(30px);transition:transform .4s cubic-bezier(.2,1,.3,1);font-family:inherit}
  #fb-root.in #fb-card{transform:none}
  @media(min-width:640px){#fb-root{align-items:center}#fb-card{border-radius:26px}}
  #fb-card h2{margin:0;font-size:20px;font-weight:700}
  .fb-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:4px}
  .fb-sub{margin:0 0 14px;font-size:13px;opacity:.65}
  .fb-x{width:44px;height:44px;border:0;border-radius:99px;background:transparent;color:inherit;display:flex;align-items:center;justify-content:center;cursor:pointer;margin-right:-8px}
  .fb-types{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px}
  .fb-type{min-height:54px;border-radius:16px;border:1.5px solid var(--line-strong,rgba(127,127,127,.3));background:transparent;color:inherit;font:600 13px inherit;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;cursor:pointer;transition:border-color .15s,background-color .15s,transform .15s}
  .fb-type:active{transform:scale(.97)}
  .fb-type[aria-pressed="true"]{border-color:var(--accent,#7c3aed);background:color-mix(in srgb,var(--accent,#7c3aed) 12%,transparent)}
  .fb-label{display:block;font-size:12px;font-weight:600;opacity:.7;margin:0 0 6px}
  #fb-msg{width:100%;box-sizing:border-box;min-height:110px;resize:vertical;border-radius:14px;border:1.5px solid var(--line-strong,rgba(127,127,127,.3));background:var(--surface-2,rgba(127,127,127,.06));color:inherit;font:15px/1.45 inherit;padding:12px 14px;outline:none}
  #fb-msg:focus{border-color:var(--accent,#7c3aed)}
  .fb-shot{display:flex;align-items:center;gap:12px;margin:14px 0 4px}
  .fb-shot .grow{flex:1;min-width:0}
  .fb-shot .t{font-size:14px;font-weight:600}
  .fb-shot .s{font-size:12px;opacity:.6}
  .fb-switch{position:relative;width:46px;height:28px;flex:none}
  .fb-switch input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer}
  .fb-switch i{position:absolute;inset:0;border-radius:99px;background:rgba(127,127,127,.35);transition:background .2s;pointer-events:none}
  .fb-switch i::after{content:'';position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s}
  .fb-switch input:checked+i{background:var(--accent,#7c3aed)}
  .fb-switch input:checked+i::after{transform:translateX(18px)}
  .fb-thumb{position:relative;margin:8px 0 0;border-radius:14px;overflow:hidden;border:1px solid var(--line-strong,rgba(127,127,127,.3));max-height:180px;background:rgba(127,127,127,.08)}
  .fb-thumb img{display:block;width:100%;height:auto}
  .fb-thumb button{position:absolute;top:8px;right:8px;min-height:34px;padding:0 12px;border-radius:99px;border:0;background:rgba(0,0,0,.7);color:#fff;font:600 12px inherit;cursor:pointer}
  .fb-wait{padding:18px;text-align:center;font-size:13px;opacity:.65}
  .fb-err{color:#dc2626;font-size:13px;margin:10px 0 0}
  .fb-send{width:100%;min-height:50px;margin-top:16px;border-radius:16px;border:0;background:var(--accent,#111);color:var(--accent-ink,#fff);font:700 15px inherit;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer}
  .fb-send:disabled{opacity:.5}
  .fb-toast{position:fixed;left:50%;bottom:calc(90px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:2200;background:#111;color:#fff;padding:12px 18px;border-radius:14px;font:600 14px inherit;box-shadow:0 10px 30px rgba(0,0,0,.3);animation:fb-pop .3s ease}
  @keyframes fb-pop{from{opacity:0;transform:translate(-50%,10px)}to{opacity:1;transform:translate(-50%,0)}}
  @media(prefers-reduced-motion:reduce){#fb-root,#fb-card,.fb-type,.fb-toast{transition:none!important;animation:none!important}}`;

  let shot = null;          // data URL of the screenshot
  let shotBusy = null;

  function loadH2C() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = H2C; s.async = true;
      s.onload = () => (window.html2canvas ? resolve(window.html2canvas) : reject(new Error('no html2canvas')));
      s.onerror = () => reject(new Error('offline'));
      document.head.appendChild(s);
    });
  }

  // html2canvas 1.4 can't read newer colour functions (color-mix gives color(srgb …), and oklch/lab), and stops
  // with an error. Before it draws, swap any of those in the copied page for plain rgba() it understands.
  const MODERN = /\b(?:color|oklch|oklab|lch|lab|hwb)\([^()]*\)/g;
  const COLOR_PROPS = ['color', 'background-color', 'background-image', 'border-top-color', 'border-right-color', 'border-bottom-color',
    'border-left-color', 'outline-color', 'box-shadow', 'text-shadow', 'text-decoration-color', 'fill', 'stroke', 'caret-color', 'column-rule-color'];
  let pctx = null;
  function toRgba(v) {
    if (!pctx) { const c = document.createElement('canvas'); c.width = c.height = 1; pctx = c.getContext('2d', { willReadFrequently: true }); }
    pctx.clearRect(0, 0, 1, 1); pctx.fillStyle = '#000'; pctx.fillStyle = v; pctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pctx.getImageData(0, 0, 1, 1).data;
    return `rgba(${r}, ${g}, ${b}, ${Math.round((a / 255) * 1000) / 1000})`;
  }
  const plain = (v) => (v && v.indexOf('(') > -1 ? v.replace(MODERN, toRgba) : v);
  function plainColours(doc) {
    const win = doc.defaultView || window;
    doc.querySelectorAll('*').forEach((el) => {
      const cs = win.getComputedStyle(el);
      for (const p of COLOR_PROPS) {
        const v = cs.getPropertyValue(p);
        if (v && MODERN.test(v)) { MODERN.lastIndex = 0; el.style.setProperty(p, plain(v), 'important'); }
        MODERN.lastIndex = 0;
      }
    });
  }

  // A picture of what's on screen (not the feedback sheet), at most 1280 px wide, as a JPEG.
  async function capture() {
    const h2c = await loadH2C();
    const bg = plain(getComputedStyle(document.body).backgroundColor);
    const canvas = await h2c(document.body, {
      x: window.scrollX, y: window.scrollY, width: window.innerWidth, height: window.innerHeight,
      windowWidth: document.documentElement.clientWidth, windowHeight: window.innerHeight,
      scale: Math.min(2, window.devicePixelRatio || 1), useCORS: true, logging: false,
      backgroundColor: bg && bg !== 'rgba(0, 0, 0, 0)' ? bg : '#ffffff',
      // Leave out this sheet, and anything still closing behind it (the All apps sheet, the What's new tour).
      ignoreElements: (el) => el.id === 'fb-root' || el.id === 'wn-root' || el.id === 'ob-root' || el.classList.contains('fb-toast') ||
        (el.classList.contains('ch-sheet') && !el.classList.contains('is-open')),
      onclone: (doc) => plainColours(doc)
    });
    const w = Math.min(1280, canvas.width), h = Math.round(canvas.height * (w / canvas.width));
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    out.getContext('2d').drawImage(canvas, 0, 0, w, h);
    return out.toDataURL('image/jpeg', 0.7);
  }

  function toast(text) {
    const t = document.createElement('div');
    t.className = 'fb-toast'; t.setAttribute('role', 'status'); t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  function open(preset) {
    const u = user();
    if (!u || !u.key || u.name === 'Guest') { toast('Sign in to send feedback.'); return; }
    if (document.getElementById('fb-root')) return;
    if (!document.getElementById('fb-css')) { const st = document.createElement('style'); st.id = 'fb-css'; st.textContent = css; document.head.appendChild(st); }
    let type = (preset && preset.type) || 'idea';
    shot = null;
    const root = document.createElement('div');
    root.id = 'fb-root';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'fb-title');
    root.innerHTML = `<div id="fb-card">
      <div class="fb-head"><h2 id="fb-title">Idea or problem?</h2><button type="button" class="fb-x" data-fb="close" aria-label="Close">${icon('x', 22)}</button></div>
      <p class="fb-sub">It goes straight to Gabriel, with the page you're on.</p>
      <div class="fb-types" role="group" aria-label="What kind">
        <button type="button" class="fb-type" data-type="idea">${icon('sparkles', 20)}Idea</button>
        <button type="button" class="fb-type" data-type="problem">${icon('info', 20)}Problem</button>
        <button type="button" class="fb-type" data-type="love">${icon('star', 20)}Love it</button>
      </div>
      <label class="fb-label" for="fb-msg" id="fb-msg-label">What's your idea?</label>
      <textarea id="fb-msg" maxlength="4000"></textarea>
      <div class="fb-shot"><div class="grow"><div class="t"><label for="fb-shot-on">Include a screenshot</label></div><div class="s">A picture of this page, so it's easy to see what you mean.</div></div>
        <span class="fb-switch"><input type="checkbox" id="fb-shot-on" role="switch" checked><i></i></span></div>
      <div id="fb-thumb"></div>
      <p class="fb-err" id="fb-err" role="alert" hidden></p>
      <button type="button" class="fb-send" data-fb="send">${icon('message', 18)}Send</button>
    </div>`;
    document.body.appendChild(root);
    requestAnimationFrame(() => root.classList.add('in'));
    const $ = (sel) => root.querySelector(sel);
    const LABELS = { idea: "What's your idea?", problem: 'What went wrong?', love: 'What do you love?' };
    const drawType = () => {
      root.querySelectorAll('.fb-type').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === type)));
      $('#fb-msg-label').textContent = LABELS[type];
    };
    const drawShot = () => {
      const on = $('#fb-shot-on').checked;
      const box = $('#fb-thumb');
      if (!on) { box.innerHTML = ''; return; }
      if (shot) box.innerHTML = `<div class="fb-thumb"><img alt="Screenshot of this page" src="${shot}"><button type="button" data-fb="noshot">Remove</button></div>`;
      else box.innerHTML = `<div class="fb-wait">${shotBusy ? 'Taking a screenshot…' : 'The screenshot couldn’t be taken here.'}</div>`;
    };
    const takeShot = () => {
      shotBusy = capture().then((d) => { shot = d; }).catch(() => { shot = null; }).finally(() => { shotBusy = null; if (root.isConnected) drawShot(); });
      drawShot();
    };
    const close = () => {
      root.classList.remove('in');
      setTimeout(() => root.remove(), reduced() ? 0 : 280);
    };
    drawType();
    takeShot();
    setTimeout(() => $('#fb-msg').focus({ preventScroll: true }), 60);

    root.addEventListener('click', async (e) => {
      if (e.target === root) return close();
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.type) { type = t.dataset.type; drawType(); return; }
      const what = t.dataset.fb;
      if (what === 'close') return close();
      if (what === 'noshot') { $('#fb-shot-on').checked = false; shot = null; drawShot(); return; }
      if (what === 'send') {
        const message = $('#fb-msg').value.trim();
        const err = $('#fb-err');
        const wantShot = $('#fb-shot-on').checked;
        if (!message && !(wantShot && shot)) { err.textContent = 'Write a few words first.'; err.hidden = false; return; }
        if (wantShot && shotBusy) { t.disabled = true; t.textContent = 'Finishing the screenshot…'; await shotBusy; }
        t.disabled = true; t.textContent = 'Sending…';
        try {
          const res = await fetch('/.netlify/functions/feedback', {
            method: 'POST', headers: { 'X-Chowaniec-Key': u.key, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type, message, page: location.pathname + location.search, title: document.title,
              device: (navigator.userAgentData && navigator.userAgentData.platform ? navigator.userAgentData.platform + ' · ' : '') + navigator.userAgent.slice(0, 160),
              viewport: `${window.innerWidth}×${window.innerHeight}`,
              theme: document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
              screenshot: wantShot && shot ? shot : undefined
            })
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Could not send it. Please try again.');
          close();
          if (window.ChowaniecHaptics) window.ChowaniecHaptics.tap('success');
          toast(type === 'love' ? 'Thank you! Gabriel will love hearing that.' : 'Thanks! Gabriel got it.');
        } catch (x) {
          err.textContent = x.message; err.hidden = false;
          t.disabled = false; t.innerHTML = `${icon('message', 18)}Send`;
        }
      }
    });
    root.addEventListener('change', (e) => { if (e.target.id === 'fb-shot-on') { if (e.target.checked && !shot && !shotBusy) takeShot(); else drawShot(); } });
    root.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }

  window.ChowaniecFeedback = { open, capture };
})();
