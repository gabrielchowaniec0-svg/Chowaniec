// The trip info card at the top of the Dominican Republic chat: flights, hotel, plan and emergency numbers, a
// countdown before the trip and "Day 3 of 8 · Today: …" during it, plus a button to the trip photo album.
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
.ch-trip{display:flex;align-items:stretch}
.ch-trip>.tb-main{flex:1;min-width:0}
.ch-trip .tb-album{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:64px;padding:6px 12px;border-left:1px solid var(--line);color:var(--text);text-decoration:none;font-size:calc(12px * var(--ts,1));font-weight:600}
#ch-trip-sheet section.today{border-top:0;background:var(--surface-2,#f1f1f3);border-radius:16px;padding:14px 16px;margin-bottom:8px}
#ch-trip-sheet h3 .dn{margin-left:auto;font-weight:500;color:var(--muted);font-size:calc(14px * var(--ts,1))}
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
  let days = [];
  const TZ = 'America/Santo_Domingo';
  const filled = () => (info ? SECTIONS.filter(([k]) => info.sections && info.sections[k]) : []);
  // Today in trip time, as YYYY-MM-DD.
  function todayStr() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  const between = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
  // Where we are: { phase: 'before', left } | { phase: 'during', n, of, plan } | { phase: 'after' } | null (no dates).
  function phase() {
    if (!info || !info.start) return null;
    const today = todayStr();
    const end = info.end || info.start;
    if (today < info.start) return { phase: 'before', left: between(today, info.start) };
    if (today > end) return { phase: 'after' };
    const d = days.find((x) => x.date === today);
    return { phase: 'during', n: between(info.start, today) + 1, of: between(info.start, end) + 1, plan: d ? d.text : '' };
  }
  const CAL = '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>';
  const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
  const IMG = '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>';
  const when = (t) => new Date(t).toLocaleDateString([], { month: 'long', day: 'numeric' });

  function renderBar() {
    let bar = document.getElementById('trip-bar');
    const list = filled();
    const ph = phase();
    if (!list.length && !(ph && ph.phase !== 'after')) { if (bar) bar.remove(); return; }
    css();
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'trip-bar';
      bar.className = 'ch-trip';
      const pinned = document.getElementById('pinned-bar');
      if (!pinned) return;
      pinned.parentNode.insertBefore(bar, pinned);
    }
    const parts = list.map(([, label]) => `<span>${label}</span>`).join(' · ');
    let icon = SECTIONS[0][2];
    let title = '<span>Trip info</span>';
    let sub = parts;
    if (ph && ph.phase === 'before') {
      icon = CAL;
      title = ph.left === 1 ? '<span>The trip starts tomorrow</span>' : `<span>Trip in ${ph.left} days</span>`;
    } else if (ph && ph.phase === 'during') {
      icon = SUN;
      title = `<span>Day ${ph.n} of ${ph.of}</span>`;
      if (ph.plan) sub = `<span>Today:</span> <span data-no-tr>${esc(ph.plan.split('\n')[0])}</span>`;
    }
    bar.innerHTML = `<button type="button" class="tb-main" aria-haspopup="dialog"><span class="ic">${svg(icon)}</span>
      <span class="gr"><span class="tt">${title}</span><span class="ss">${sub}</span></span>
      ${svg('<path d="m9 18 6-6-6-6"/>', 18)}</button>
      <a class="tb-album" href="/group/album/?room=vacation" aria-label="Trip photos">${svg(IMG, 20)}<span>Photos</span></a>`;
    bar.querySelector('.tb-main').onclick = openSheet;
  }

  function todayHtml() {
    const ph = phase();
    if (!ph || ph.phase === 'after') return '';
    if (ph.phase === 'before') {
      const d = new Date(info.start + 'T12:00:00Z').toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
      return `<section class="today"><h3>${svg(CAL)}<span>${ph.left === 1 ? 'The trip starts tomorrow' : `Trip in ${ph.left} days`}</span></h3><div class="ch-trip-body">${esc(d)}</div></section>`;
    }
    return `<section class="today"><h3>${svg(SUN)}<span>Today</span><span class="dn">Day ${ph.n} of ${ph.of}</span></h3>${ph.plan ? `<div class="ch-trip-body">${rich(ph.plan)}</div>` : '<p class="upd">Nothing written for today. Enjoy!</p>'}</section>`;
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
      ${todayHtml()}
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
  try { info = JSON.parse(localStorage.getItem(KEY) || 'null'); days = JSON.parse(localStorage.getItem(KEY + '_days') || '[]') || []; } catch (e) { info = null; }
  async function load() {
    try {
      const res = await fetch('/.netlify/functions/account?trip=1', { headers: { 'X-Chowaniec-Key': user.key }, cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      info = data.info || null;
      days = Array.isArray(data.days) ? data.days : [];
      try { localStorage.setItem(KEY + '_days', JSON.stringify(days)); } catch (e) { /* storage blocked */ }
      try { localStorage.setItem(KEY, JSON.stringify(info)); } catch (e) { /* storage blocked */ }
      renderBar();
    } catch (e) { /* offline: keep the saved copy */ }
  }
  const start = () => {
    renderBar();
    load().then(() => {
      // From the 8 am notification: open the card straight away.
      try { if (new URLSearchParams(location.search).get('trip') && info && !document.getElementById('ch-trip-sheet')) openSheet(); } catch (e) { /* ignore */ }
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
})();
