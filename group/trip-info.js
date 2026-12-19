// The trip info card at the top of the Dominican Republic chat: flights, hotel, plan and emergency numbers.
// Gabriel writes it on /admin/ (netlify/functions/admin.mjs, action 'trip-info'); everyone in the trip chat reads it
// from /.netlify/functions/account?trip=1. A tap opens the whole card; phone numbers and links are tappable.
(function () {
  'use strict';
  let room = 'everyone';
  try { room = new URLSearchParams(location.search).get('room') || localStorage.getItem('chowaniec_group_room') || 'everyone'; } catch (e) { /* ignore */ }
  if (room !== 'vacation') return;
  const user = window.getChowaniecUser && window.getChowaniecUser();
  if (!user || !user.key) return;

  const SECTIONS = [
    ['flights', 'Flights', '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>'],
    ['hotel', 'Hotel', '<path d="M2 20V8l10-5 10 5v12M6 20v-6h12v6M2 20h20M10 10h4"/>'],
    ['plan', 'Plan', '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'],
    ['emergency', 'Emergency numbers', '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>'],
    ['other', 'Other', '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>']
  ];
  const svg = (d, s) => `<svg width="${s || 20}" height="${s || 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // Escaped text with tappable links and phone numbers.
  function rich(text) {
    return esc(text)
      .replace(/\bhttps?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`)
      .replace(/(^|[\s(:])(\+?\d[\d\s().-]{6,}\d)/g, (m, pre, num) => `${pre}<a href="tel:${num.replace(/[^\d+]/g, '')}">${num}</a>`);
  }

  function css() {
    if (document.getElementById('ch-trip-style')) return;
    const s = document.createElement('style');
    s.id = 'ch-trip-style';
    s.textContent = `
.ch-trip{flex-shrink:0;position:relative;z-index:25;background:var(--chrome);-webkit-backdrop-filter:saturate(1.6) blur(18px);backdrop-filter:saturate(1.6) blur(18px);border-bottom:1px solid var(--line)}
.ch-trip>button{display:flex;align-items:center;gap:12px;width:100%;min-height:56px;padding:8px 16px;text-align:left;background:none;border:0;color:var(--text);cursor:pointer;font:inherit}
.ch-trip .ic{width:36px;height:36px;border-radius:12px;background:var(--text);color:var(--bg,#fff);display:flex;align-items:center;justify-content:center;flex:none}
.ch-trip .tt{font-weight:600;font-size:calc(15px * var(--ts,1))}
.ch-trip .ss{font-size:calc(13px * var(--ts,1));color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ch-trip .gr{flex:1;min-width:0;display:flex;flex-direction:column}
#ch-trip-sheet{position:fixed;inset:0;z-index:10030;display:flex;align-items:flex-end;justify-content:center;background:rgba(10,10,14,.45);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
#ch-trip-sheet .box{width:100%;max-width:560px;max-height:88vh;overflow:auto;background:var(--surface,#fff);color:var(--text);border-radius:26px 26px 0 0;padding:22px 20px calc(env(safe-area-inset-bottom,0px) + 22px);animation:chTripUp .3s cubic-bezier(.2,.9,.3,1.05)}
#ch-trip-sheet h2{font:400 calc(26px * var(--ts,1))/1.2 var(--ch-font-display,Georgia,serif);margin:0 0 4px}
#ch-trip-sheet .upd{font-size:calc(13px * var(--ts,1));color:var(--muted);margin:0 0 14px}
#ch-trip-sheet section{padding:14px 0;border-top:1px solid var(--line)}
#ch-trip-sheet h3{display:flex;align-items:center;gap:10px;font-size:calc(16px * var(--ts,1));font-weight:600;margin:0 0 6px}
#ch-trip-sheet .ch-trip-body{font-size:calc(16px * var(--ts,1));line-height:1.5;white-space:pre-wrap;word-break:break-word;color:var(--text-2,var(--text))}
#ch-trip-sheet .ch-trip-body a{color:inherit;font-weight:600;text-decoration:underline}
#ch-trip-sheet .close{margin-top:10px;width:100%;min-height:52px;border-radius:999px;border:0;background:var(--surface-2,#f1f1f3);color:var(--text);font:600 calc(17px * var(--ts,1)) var(--ch-font-ui,system-ui);cursor:pointer}
@keyframes chTripUp{from{transform:translateY(40px);opacity:0}}`;
    document.head.appendChild(s);
  }

  let info = null;
  const filled = () => (info ? SECTIONS.filter(([k]) => info.sections && info.sections[k]) : []);
  const when = (t) => new Date(t).toLocaleDateString([], { month: 'long', day: 'numeric' });

  function renderBar() {
    let bar = document.getElementById('trip-bar');
    const list = filled();
    if (!list.length) { if (bar) bar.remove(); return; }
    css();
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'trip-bar';
      bar.className = 'ch-trip';
      const pinned = document.getElementById('pinned-bar');
      if (!pinned) return;
      pinned.parentNode.insertBefore(bar, pinned);
    }
    bar.innerHTML = `<button type="button" aria-haspopup="dialog"><span class="ic">${svg(SECTIONS[0][2])}</span>
      <span class="gr"><span class="tt">Trip info</span><span class="ss">${list.map(([, label]) => `<span>${label}</span>`).join(' · ')}</span></span>
      ${svg('<path d="m9 18 6-6-6-6"/>', 18)}</button>`;
    bar.firstElementChild.onclick = openSheet;
  }

  function openSheet() {
    css();
    const el = document.createElement('div');
    el.id = 'ch-trip-sheet';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'ch-trip-h');
    el.innerHTML = `<div class="box"><h2 id="ch-trip-h">Trip info</h2>
      ${info.updatedAt ? `<p class="upd">Updated ${esc(when(info.updatedAt))}</p>` : ''}
      ${filled().map(([k, label, icon]) => `<section><h3>${svg(icon)}<span>${label}</span></h3><div class="ch-trip-body">${rich(info.sections[k])}</div></section>`).join('')}
      <button type="button" class="close">Close</button></div>`;
    const shut = () => { el.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') shut(); };
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('.close')) shut(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(el);
    el.querySelector('.close').focus();
  }

  const KEY = 'chowaniec_trip_info';
  try { info = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { info = null; }
  async function load() {
    try {
      const res = await fetch('/.netlify/functions/account?trip=1', { headers: { 'X-Chowaniec-Key': user.key }, cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      info = data.info || null;
      try { localStorage.setItem(KEY, JSON.stringify(info)); } catch (e) { /* storage blocked */ }
      renderBar();
    } catch (e) { /* offline: keep the saved copy */ }
  }
  const start = () => { renderBar(); load(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
})();
