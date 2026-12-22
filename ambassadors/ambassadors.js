// Ambassador hub: who's on track this month, each ambassador's checklist, the monthly task template, post ideas,
// and the personal page an ambassador opens from their own link (?t=…) without a family sign-in.
(function () {
  'use strict';
  const S = window.ChowaniecSettings;
  const $ = S.$;
  const esc = S.esc;
  const API = '/.netlify/functions/ambassadors';
  const TOKEN = window.AMB_TOKEN || '';

  const SVG = (d, w) => `<svg width="${w || 20}" height="${w || 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
  const IC = {
    left: SVG('<path d="m15 18-6-6 6-6"/>'), right: SVG('<path d="m9 18 6-6-6-6"/>'),
    x: SVG('<path d="M18 6 6 18M6 6l12 12"/>', 18), plus: SVG('<path d="M12 5v14M5 12h14"/>', 18),
    link: SVG('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>', 18),
    edit: SVG('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>', 18),
    users: SVG('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>', 26),
    star: SVG('<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>', 18),
    chev: SVG('<path d="m9 18 6-6-6-6"/>', 18)
  };
  const STATUS = { ok: 'On track', behind: 'Behind', idle: 'Not started', done: 'All done', none: 'No tasks' };
  const FILTERS = [['all', 'All'], ['ok', 'On track'], ['behind', 'Behind'], ['idle', 'Not started'], ['done', 'All done']];

  const monthLabel = (key) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const pct = (s) => (s.total ? Math.round(s.done / s.total * 100) : 0);
  const chip = (s) => `<span class="st st-${s.code}">${esc(s.label || STATUS[s.code] || '')}</span>`;
  const meter = (s, label) => `<div class="meter" role="progressbar" aria-label="${esc(label || 'Tasks done')}" aria-valuemin="0" aria-valuemax="${s.total}" aria-valuenow="${s.done}"><i class="m-${s.code}" style="width:${pct(s)}%"></i></div>`;

  // Small, safe Markdown for the post ideas: headings, lists, bold, italics and links.
  function md(text) {
    const inline = (t) => esc(t)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    const out = [];
    let list = null, para = [];
    const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null; } };
    String(text || '').split('\n').forEach((line) => {
      const h = line.match(/^#{1,3}\s+(.*)/), li = line.match(/^\s*[-*]\s+(.*)/);
      if (h) { flush(); out.push(`<h3>${inline(h[1])}</h3>`); }
      else if (li) { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } (list = list || []).push(`<li>${inline(li[1])}</li>`); }
      else if (!line.trim()) flush();
      else { if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null; } para.push(line.trim()); }
    });
    flush();
    return out.join('');
  }

  const haptic = () => { if (window.ChowaniecHaptics) window.ChowaniecHaptics.tap('light'); };

  // ---------------------------------------------------------------- personal page (?t=…)
  if (TOKEN) {
    let mine = null;
    const renderMine = () => {
      const m = mine;
      const main = $('main');
      $('family-header').querySelector('.ch-header__title').textContent = 'My checklist';
      $('family-header').querySelector('.ch-iconbtn').classList.add('hidden');
      if (!m.active) {
        main.innerHTML = `<section class="card ch-empty"><span class="ch-empty__icon">${IC.users}</span><span class="ch-empty__title">Your checklist is paused</span><p>Ask Vicky if you'd like to start again.</p></section>`;
        return;
      }
      main.innerHTML = `
        <section class="card amb-hero">
          <p class="eyebrow">${esc(monthLabel(m.month))}</p>
          <h2 class="hero-name">Hi ${esc(m.name)}</h2>
          <div class="hero-row">${chip(m.status)}<span class="count">${m.status.done} of ${m.status.total} done</span></div>
          ${meter(m.status)}
          <p class="hint">${m.status.code === 'done' ? 'Everything is done for this month. Thank you!' : 'Tick each task when you’ve done it. The family sees your progress.'}</p>
        </section>
        <section class="card" aria-labelledby="h-tasks"><h2 id="h-tasks">This month</h2>${taskList(m.tasks, true, 'mine')}</section>
        ${m.faq ? `<section class="card faq" aria-labelledby="h-faq"><h2 id="h-faq">Post ideas &amp; answers</h2><div class="md">${md(m.faq)}</div></section>` : ''}
        <p class="lead small">This page is just for you. Please don't share the link.</p>`;
      main.querySelectorAll('input[data-task]').forEach((cb) => cb.addEventListener('change', () => {
        haptic();
        S.api(API, { method: 'POST', body: { t: TOKEN, action: 'toggle', task: cb.dataset.task, done: cb.checked } })
          .then((d) => { mine = d; renderMine(); if (d.status.code === 'done' && window.ChowaniecPolish) window.ChowaniecPolish.celebrate('list'); })
          .catch((e) => { S.toast(e.message, true); loadMine(); });
      }));
    };
    const loadMine = () => S.api(`${API}?t=${encodeURIComponent(TOKEN)}`).then((d) => { mine = d; renderMine(); }).catch((e) => {
      $('main').innerHTML = `<section class="card ch-empty"><span class="ch-empty__icon">${IC.link}</span><span class="ch-empty__title">This link doesn't work</span><p>${esc(e.message)}</p></section>`;
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', loadMine); else loadMine();
    setInterval(() => { if (!document.hidden && mine) loadMine(); }, 60000);
    return;
  }

  // ---------------------------------------------------------------- family pages
  let data = null;
  let month = new URLSearchParams(location.search).get('month') || '';
  let filter = 'all';
  let sort = 'status';
  let openId = new URLSearchParams(location.search).get('id') || '';
  let busy = false;

  function taskList(tasks, canTick, prefix) {
    if (!tasks.length) return '<p class="muted">No tasks this month. The heads can add some under Monthly tasks.</p>';
    return '<ul class="tasks">' + tasks.map((t) => `<li class="${t.done ? 'done' : ''}">
        <input type="checkbox" class="ch-check" id="${prefix}-${t.id}" data-task="${esc(t.id)}" ${t.done ? 'checked' : ''} ${canTick ? '' : 'disabled'}>
        <label for="${prefix}-${t.id}">${esc(t.text)}</label>
        ${t.done && t.doneBy ? `<span class="by">${esc(t.doneBy)}</span>` : ''}</li>`).join('') + '</ul>';
  }

  const ORDER = { behind: 0, idle: 1, ok: 2, done: 3, none: 4 };
  function sorted(list) {
    const l = list.slice();
    if (sort === 'name') l.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'progress') l.sort((a, b) => pct(b.status) - pct(a.status) || a.name.localeCompare(b.name));
    else l.sort((a, b) => ORDER[a.status.code] - ORDER[b.status.code] || pct(a.status) - pct(b.status) || a.name.localeCompare(b.name));
    return l;
  }

  function render() {
    const d = data;
    $('btn-add').classList.toggle('hidden', !d.head);
    const active = d.ambassadors.filter((a) => a.active);
    const paused = d.ambassadors.filter((a) => !a.active);
    const counts = { all: active.length };
    active.forEach((a) => { const c = a.status.code === 'none' ? 'idle' : a.status.code; counts[c] = (counts[c] || 0) + 1; });
    const shown = sorted(active.filter((a) => filter === 'all' || a.status.code === filter || (filter === 'idle' && a.status.code === 'none')));
    const i = d.months.indexOf(d.month);
    const day = d.month === d.current ? `${Math.round(d.elapsed * 100)}% of the month gone` : 'Month finished';
    const card = (a) => `<button type="button" class="amb" data-open="${a.id}">
        <span class="amb-top"><span class="amb-name">${esc(a.name)}</span>${chip(a.status)}</span>
        <span class="amb-sub">${esc([a.platform, a.handle].filter(Boolean).join(' · ') || 'Ambassador')}</span>
        ${meter(a.status, `${a.name}: tasks done`)}
        <span class="amb-foot"><span>${a.status.done} of ${a.status.total} done</span>${IC.chev}</span>
      </button>`;
    $('main').innerHTML = `
      <p class="lead">Every ambassador gets the same monthly checklist (plus any extras). They tick it off from their own link, and you can see who's on track here.</p>
      <section class="card monthbar" aria-label="Month">
        <button type="button" class="xbtn" data-month="${esc(d.months[i + 1] || '')}" ${d.months[i + 1] ? '' : 'disabled'} aria-label="Earlier month">${IC.left}</button>
        <div class="mb-mid"><b>${esc(monthLabel(d.month))}</b><span>${esc(day)}</span>${d.month === d.current ? `<span class="mb-track" aria-hidden="true"><i style="width:${Math.round(d.elapsed * 100)}%"></i></span>` : ''}</div>
        <button type="button" class="xbtn" data-month="${esc(d.months[i - 1] || '')}" ${i > 0 ? '' : 'disabled'} aria-label="Later month">${IC.right}</button>
      </section>
      ${active.length ? `<div class="filters" role="group" aria-label="Show">
        ${FILTERS.map(([k, label]) => `<button type="button" class="fchip f-${k}" data-filter="${k}" aria-pressed="${filter === k}">${label}<b>${counts[k] || 0}</b></button>`).join('')}
      </div>
      <div class="sortrow"><label for="sort">Sort by</label><select id="sort"><option value="status">Needs attention first</option><option value="progress">Most done first</option><option value="name">Name</option></select></div>` : ''}
      <div class="amb-list">${shown.map(card).join('') || (active.length ? '<p class="muted pad">Nobody here right now.</p>' : `<section class="card ch-empty"><span class="ch-empty__icon">${IC.users}</span><span class="ch-empty__title">No ambassadors yet</span><p>${d.head ? 'Tap <b>Add</b> to add the first one. Then set the monthly tasks below.' : 'The heads can add ambassadors here.'}</p></section>`)}</div>
      ${paused.length ? `<h2 class="section-h">Paused</h2><div class="amb-list paused">${paused.map(card).join('')}</div>` : ''}
      ${d.head ? templateCard(d) + faqCard(d) : (d.faq ? `<section class="card faq"><h2>Post ideas &amp; answers</h2><div class="md">${md(d.faq)}</div></section>` : '')}`;
    const sel = $('sort');
    if (sel) { sel.value = sort; sel.addEventListener('change', () => { sort = sel.value; render(); }); }
    bindHead();
    if (openId) { const id = openId; openId = ''; openDetail(id); }
  }

  function templateCard(d) {
    return `<section class="card" aria-labelledby="h-tpl"><h2 id="h-tpl">Monthly tasks</h2>
      <p class="muted">Every active ambassador gets these at the start of each month. New tasks are added to this month's lists right away.</p>
      <ol class="tpl" id="tpl">${d.template.map((t) => `<li data-id="${esc(t.id)}"><span>${esc(t.text)}</span><button type="button" class="xbtn" data-tpl-del="${esc(t.id)}" aria-label="Remove ${esc(t.text)}">${IC.x}</button></li>`).join('')}</ol>
      <form class="addrow" id="tpl-form"><input type="text" id="tpl-new" maxlength="140" autocomplete="off" aria-label="New monthly task"><button type="submit" class="btn solid">Add</button></form>
    </section>`;
  }
  function faqCard(d) {
    return `<section class="card faq" aria-labelledby="h-faq"><h2 id="h-faq">Post ideas &amp; answers</h2>
      <p class="muted">Shown on every ambassador's personal page. Use # for headings and - for lists.</p>
      <label class="sr" for="faq-text">Post ideas and answers</label>
      <textarea id="faq-text" rows="6" maxlength="8000">${esc(d.faq)}</textarea>
      <div class="row-end"><button type="button" class="btn" id="faq-preview">Preview</button><button type="button" class="btn solid" id="faq-save">Save</button></div>
      <div class="md hidden" id="faq-md"></div>
    </section>`;
  }

  function bindHead() {
    const form = $('tpl-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = $('tpl-new').value.trim();
        if (!v) return;
        saveTemplate(data.template.concat({ text: v })).then(() => { const n = $('tpl-new'); if (n) n.focus(); });
      });
    }
    const save = $('faq-save');
    if (save) {
      save.addEventListener('click', () => S.api(API, { method: 'POST', body: { action: 'faq', markdown: $('faq-text').value } })
        .then((r) => { data.faq = r.faq; S.toast('Post ideas saved'); }).catch((e) => S.toast(e.message, true)));
      $('faq-preview').addEventListener('click', () => { const box = $('faq-md'); box.innerHTML = md($('faq-text').value) || '<p class="muted">Nothing yet.</p>'; box.classList.toggle('hidden'); });
    }
  }
  function saveTemplate(list) {
    return S.api(API, { method: 'POST', body: { action: 'template', tasks: list } }).then((r) => { data.template = r.template; return load(); }).catch((e) => S.toast(e.message, true));
  }

  // ---------------------------------------------------------------- sheets
  function sheet(title, html, opts) {
    closeSheet();
    const wrap = document.createElement('div');
    wrap.className = 'amb-sheet';
    wrap.id = 'amb-sheet';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'sheet-title');
    wrap.innerHTML = `<div class="amb-sheet__panel card${opts && opts.wide ? ' wide' : ''}">
        <div class="sheet-head"><h2 id="sheet-title" class="sheet-title">${esc(title)}</h2><button type="button" class="xbtn" data-close aria-label="Close">${IC.x}</button></div>
        <div class="sheet-body">${html}</div></div>`;
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) closeSheet(); });
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
    document.body.appendChild(wrap);
    document.body.style.overflow = 'hidden';
    // Forms focus their first field; the detail sheet focuses its close button (so the keyboard doesn't pop up).
    const first = opts && opts.noFocus ? wrap.querySelector('[data-close]') : (wrap.querySelector('input, textarea, select, button:not([data-close])') || wrap.querySelector('button'));
    if (first) first.focus({ preventScroll: true });
    return wrap.querySelector('.sheet-body');
  }
  function closeSheet() {
    const old = $('amb-sheet');
    if (old) old.remove();
    document.body.style.overflow = '';
  }

  function openDetail(id) {
    S.api(`${API}?id=${encodeURIComponent(id)}`).then((r) => showDetail(r.ambassador)).catch((e) => S.toast(e.message, true));
  }

  function showDetail(a, keepMonth) {
    const head = data.head;
    const cur = a.months.find((m) => m.month === (keepMonth || data.current)) || a.months[0] || { month: data.current, tasks: [], status: a.status };
    const link = a.token ? `${location.origin}/ambassadors/?t=${a.token}` : '';
    const body = sheet(a.name, `
      <p class="amb-sub">${esc([a.platform, a.handle].filter(Boolean).join(' · ') || 'Ambassador')}${a.member ? ` · linked to ${esc(a.member)}` : ''}${a.active ? '' : ' · paused'}</p>
      <div class="hero-row">${chip(cur.status)}<span class="count">${cur.status.done} of ${cur.status.total} done · ${esc(monthLabel(cur.month))}</span></div>
      ${meter(cur.status)}
      ${taskList(cur.tasks, a.canTick && cur.month === data.current, 'd')}
      ${a.months.length > 1 ? `<h3 class="sub-h">Past months</h3><div class="history">${a.months.map((m) => `<button type="button" class="hist${m.month === cur.month ? ' on' : ''}" data-hist="${esc(m.month)}"><span>${esc(monthLabel(m.month))}</span><span>${m.status.done}/${m.status.total}</span>${chip(m.status)}</button>`).join('')}</div>` : ''}
      ${a.notes ? `<h3 class="sub-h">Notes</h3><p class="notes">${esc(a.notes)}</p>` : ''}
      ${a.contact ? `<h3 class="sub-h">Contact</h3><p class="notes">${esc(a.contact)}</p>` : ''}
      ${head ? `<h3 class="sub-h">Personal link</h3>
        <p class="muted">${esc(a.name)} opens this to see and tick their own checklist. No family sign-in needed.</p>
        <div class="amb-linkrow"><input type="text" readonly value="${esc(link)}" aria-label="Personal link" id="amb-link"><button type="button" class="btn" data-copy>${IC.link}Copy</button></div>
        <div class="actions">
          <button type="button" class="btn" data-edit>${IC.edit}Edit</button>
          <button type="button" class="btn" data-pause>${a.active ? 'Pause' : 'Resume'}</button>
          <button type="button" class="btn" data-reset>New link</button>
          <button type="button" class="btn danger" data-delete>Remove</button>
        </div>` : ''}`, { noFocus: true });
    body.querySelectorAll('input[data-task]').forEach((cb) => cb.addEventListener('change', () => {
      haptic();
      S.api(API, { method: 'POST', body: { action: 'toggle', id: a.id, month: cur.month, task: cb.dataset.task, done: cb.checked } })
        .then(() => { load(); openDetailKeep(a.id, cur.month); }).catch((e) => { S.toast(e.message, true); openDetailKeep(a.id, cur.month); });
    }));
    body.querySelectorAll('[data-hist]').forEach((b) => b.addEventListener('click', () => showDetail(a, b.dataset.hist)));
    if (!head) return;
    body.querySelector('[data-copy]').addEventListener('click', () => {
      const done = () => S.toast('Link copied');
      if (navigator.clipboard) navigator.clipboard.writeText(link).then(done).catch(() => { $('amb-link').select(); });
      else $('amb-link').select();
    });
    body.querySelector('[data-edit]').addEventListener('click', () => editForm(a));
    body.querySelector('[data-pause]').addEventListener('click', () => post({ action: 'update', id: a.id, active: !a.active }).then(() => { load(); openDetail(a.id); }));
    body.querySelector('[data-reset]').addEventListener('click', () => confirmSheet(`Make a new link for ${a.name}?`, 'The old link stops working. Send them the new one.', 'Make new link', () =>
      post({ action: 'reset-link', id: a.id }).then(() => { S.toast('New link made'); openDetail(a.id); })));
    body.querySelector('[data-delete]').addEventListener('click', () => confirmSheet(`Remove ${a.name}?`, 'Their checklists and history are deleted, and their link stops working.', 'Remove', () =>
      post({ action: 'delete', id: a.id }).then(() => { closeSheet(); load(); S.toast(`${a.name} removed`); }), true));
  }
  function openDetailKeep(id, m) { S.api(`${API}?id=${encodeURIComponent(id)}`).then((r) => showDetail(r.ambassador, m)).catch(() => {}); }

  function confirmSheet(title, text, yes, fn, danger) {
    const body = sheet(title, `<p class="muted">${esc(text)}</p><div class="actions"><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn ${danger ? 'danger' : 'solid'}" data-yes>${esc(yes)}</button></div>`);
    body.querySelector('[data-yes]').addEventListener('click', () => { closeSheet(); fn(); });
  }

  function post(body) {
    if (busy) return Promise.reject(new Error('busy'));
    busy = true;
    return S.api(API, { method: 'POST', body }).finally(() => { busy = false; }).catch((e) => { if (e.message !== 'busy') S.toast(e.message, true); throw e; });
  }

  function editForm(a) {
    const isNew = !a;
    a = a || { name: '', platform: '', handle: '', contact: '', notes: '', member: '', extra: [] };
    const people = (data.people || []).map((n) => `<option value="${esc(n)}" ${a.member === n ? 'selected' : ''}>${esc(n)}</option>`).join('');
    const body = sheet(isNew ? 'New ambassador' : `Edit ${a.name}`, `
      <form id="amb-form" class="form">
        <div class="field"><label for="f-name">Name</label><input type="text" id="f-name" maxlength="60" autocomplete="off" value="${esc(a.name)}" required></div>
        <div class="two">
          <div class="field"><label for="f-platform">Platform</label><input type="text" id="f-platform" maxlength="40" list="platforms" autocomplete="off" value="${esc(a.platform)}"></div>
          <div class="field"><label for="f-handle">Handle</label><input type="text" id="f-handle" maxlength="80" autocomplete="off" value="${esc(a.handle)}"></div>
        </div>
        <datalist id="platforms"><option value="YouTube"><option value="TikTok"><option value="Instagram"><option value="Snapchat"><option value="School"></datalist>
        <div class="field"><label for="f-contact">How to reach them</label><input type="text" id="f-contact" maxlength="200" autocomplete="off" value="${esc(a.contact)}"></div>
        <div class="field"><label for="f-member">Family member</label><select id="f-member"><option value="">Not in the family app</option>${people}</select>
          <span class="help">If they're in the family app, they can tick their own list here too.</span></div>
        <div class="field"><label for="f-extra">Extra tasks just for them</label><textarea id="f-extra" rows="3" maxlength="1400">${esc((a.extra || []).map((t) => t.text).join('\n'))}</textarea><span class="help">One per line. Added on top of the monthly tasks.</span></div>
        <div class="field"><label for="f-notes">Notes</label><textarea id="f-notes" rows="3" maxlength="2000">${esc(a.notes)}</textarea></div>
        <p class="err" id="f-err" role="alert"></p>
        <div class="actions"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn solid">${isNew ? 'Add ambassador' : 'Save'}</button></div>
      </form>`);
    body.querySelector('#amb-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fields = {
        name: $('f-name').value, platform: $('f-platform').value, handle: $('f-handle').value, contact: $('f-contact').value,
        member: $('f-member').value, notes: $('f-notes').value,
        extra: $('f-extra').value.split('\n').map((t) => t.trim()).filter(Boolean).map((text) => { const old = (a.extra || []).find((x) => x.text === text); return old ? { id: old.id, text } : { text }; })
      };
      if (!fields.name.trim()) { $('f-err').textContent = 'Give them a name.'; return; }
      post(Object.assign({ action: isNew ? 'create' : 'update', id: a.id }, fields)).then((r) => {
        load();
        S.toast(isNew ? `${r.ambassador.name} added` : 'Saved');
        openDetail(r.ambassador.id);
      }).catch((err) => { if (err.message !== 'busy') $('f-err').textContent = err.message; });
    });
  }

  // ---------------------------------------------------------------- loading
  function load() {
    return S.api(`${API}${month ? `?month=${encodeURIComponent(month)}` : ''}`, { offline: true }).then((d) => {
      data = d;
      month = d.month;
      const keep = document.activeElement && document.activeElement.id;
      render();
      if (keep && $(keep) && keep !== 'main') $(keep).focus({ preventScroll: true });
    }).catch((e) => { if (!data) $('main').innerHTML = `<p style="text-align:center;padding:32px 12px;color:var(--ch-muted)">${esc(e.message)}</p>`; S.toast(e.message, true); });
  }

  function start() {
    load();
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('amb-sheet')) closeSheet(); });
    $('btn-add').addEventListener('click', () => editForm(null));
    $('main').addEventListener('click', (e) => {
      const open = e.target.closest('[data-open]');
      if (open) return openDetail(open.dataset.open);
      const m = e.target.closest('[data-month]');
      if (m && m.dataset.month) { month = m.dataset.month; history.replaceState(null, '', month === data.current ? '/ambassadors/' : `/ambassadors/?month=${month}`); return load(); }
      const f = e.target.closest('[data-filter]');
      if (f) { filter = f.dataset.filter; return render(); }
      const del = e.target.closest('[data-tpl-del]');
      if (del) return saveTemplate(data.template.filter((t) => t.id !== del.dataset.tplDel));
      return undefined;
    });
    setInterval(() => {
      const typing = document.activeElement && document.activeElement.matches('input[type=text], textarea, select');
      if (!document.hidden && !$('amb-sheet') && !typing) load();
    }, 30000);
  }
  S.whenSignedIn(start);
})();
