// Content board: the family's videos from idea to posted.
// Drag a card to another column (mouse: just drag; touch: press and hold, then drag), or use "Move to…".
// Tap a card to edit it. "Update from meeting notes" asks the AI what changed; you approve each suggestion.
(function () {
  'use strict';
  const S = window.ChowaniecSettings;
  const $ = S.$;
  const esc = S.esc;
  const API = '/.netlify/functions/board';
  const COLORS = { idea: '#a855f7', scripted: '#3b82f6', filmed: '#f59e0b', edited: '#14b8a6', posted: '#22c55e' };
  const FACE = ['#f97316', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#ef4444', '#6366f1', '#ca8a04'];
  const svg = (d, w) => `<svg width="${w || 18}" height="${w || 18}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    more: svg('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
    cal: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', 13),
    check: svg('<path d="M20 6 9 17l-5-5"/>', 13),
    note: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>', 13),
    x: svg('<path d="M18 6 6 18M6 6l12 12"/>', 16),
    arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 16)
  };

  let board = { v: -1, cards: [], log: [] }, columns = [], channels = [];
  let filter = { channel: '', person: '' };
  let notes = [];
  let editing = null;         // card being edited (null = new)
  let checklist = [];
  let dragging = null;
  let busy = false;
  let proposals = [], proposalNote = '';

  const people = () => (typeof window.chowaniecPeople === 'function' ? window.chowaniecPeople() : ['Gabriel', 'Victoria', 'Nicole', 'Liliana', 'Amelia', 'Emilia']);
  const faceColor = (name) => FACE[Math.abs([...name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)) % FACE.length];
  const colName = (id) => (columns.find((c) => c.id === id) || {}).name || id;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const fmtDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' });

  // ---------- drawing ----------
  function visible(card) {
    return (!filter.channel || card.channel === filter.channel) && (!filter.person || card.people.includes(filter.person) || card.owner === filter.person);
  }
  function cardHtml(c) {
    const done = c.checklist.filter((x) => x.done).length;
    const late = c.due && c.due < today() && c.column !== 'posted';
    const meta = [
      `<span class="bd-tag ${c.channel === channels[1] ? 'bd-tag--ch2' : 'bd-tag--ch1'}">${esc(c.channel === channels[1] ? 'Not Lily & Emilia' : 'Chowaniec Family')}</span>`,
      c.due ? `<span class="bd-tag${late ? ' bd-tag--late' : ''}">${IC.cal}${esc(fmtDate(c.due))}</span>` : '',
      c.checklist.length ? `<span class="bd-tag">${IC.check}${done}/${c.checklist.length}</span>` : '',
      c.noteId ? `<span class="bd-tag" title="Has a linked note">${IC.note}</span>` : ''
    ].join('');
    const faces = c.people.slice(0, 4).map((p) => `<span class="bd-face" style="--_c:${faceColor(p)}" title="${esc(p)}">${esc(p[0])}</span>`).join('');
    return `<article class="bd-card" tabindex="0" data-id="${c.id}" aria-label="${esc(c.title)}, ${esc(colName(c.column))}">
      <div class="bd-card__top"><span class="bd-card__title">${esc(c.title)}</span>
        <button type="button" class="bd-card__more" data-more="${c.id}" aria-label="Move or delete ${esc(c.title)}">${IC.more}</button></div>
      <div class="bd-card__meta">${meta}${faces ? `<span class="bd-faces">${faces}</span>` : ''}</div></article>`;
  }
  function render() {
    const box = $('board');
    box.removeAttribute('aria-busy');
    const keepScroll = box.scrollLeft;
    box.innerHTML = columns.map((col) => {
      const cards = board.cards.filter((c) => c.column === col.id).sort((a, b) => a.pos - b.pos);
      const shown = cards.filter(visible);
      return `<section class="bd-col" data-col="${col.id}" aria-labelledby="col-${col.id}">
        <div class="bd-col__head"><span class="bd-col__dot" style="--_c:${COLORS[col.id]}"></span><h2 class="bd-col__name" id="col-${col.id}">${esc(col.name)}</h2><span class="bd-col__count">${shown.length}</span></div>
        <div class="bd-cards" data-cards="${col.id}">${shown.map(cardHtml).join('') || `<div class="bd-empty">${cards.length ? 'Nothing matches the filter' : col.id === 'idea' ? 'Add a video idea' : 'Drag a video here'}</div>`}</div></section>`;
    }).join('');
    box.scrollLeft = keepScroll;
    $('activity').innerHTML = (board.log || []).slice(0, 15).map((l) => `<li><b>${esc(l.who)}</b> ${esc(l.text)} · ${esc(new Date(l.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</li>`).join('') || '<li>Nothing yet.</li>';
  }
  function renderFilters() {
    const chip = (kind, value, label) => `<button type="button" class="ch-chip" data-filter="${kind}" data-value="${esc(value)}" aria-pressed="${filter[kind] === value}">${esc(label)}</button>`;
    $('filters').innerHTML = chip('channel', '', 'All') + channels.map((c) => chip('channel', c, c === channels[1] ? 'Not Lily & Emilia' : 'Chowaniec Family')).join('') +
      '<span class="bd-sep" aria-hidden="true"></span>' + people().map((p) => chip('person', p, p)).join('');
  }

  // ---------- data ----------
  function take(data) {
    if (data.columns) columns = data.columns;
    if (data.channels) channels = data.channels;
    if (data.board) board = data.board;
    render();
  }
  async function load(quiet) {
    try {
      const data = await S.api(API, { offline: true });
      if (quiet && data.board.v === board.v) return;
      const first = !channels.length;
      take(data);
      if (first) renderFilters();
    } catch (e) {
      if (quiet) return;
      S.toast(e.message, true);
      if (!channels.length) { $('board').removeAttribute('aria-busy'); $('board').innerHTML = `<p class="bd-empty" style="margin:16px;flex:1">${esc(e.message)}</p>`; }
    }
  }
  async function act(body) {
    busy = true;
    try { const data = await S.api(API, { method: 'POST', body }); take(data); return data; }
    catch (e) { S.toast(e.message, true); load(true); throw e; }
    finally { busy = false; }
  }

  // ---------- sheets ----------
  function openSheet(id) {
    const el = $(id);
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('is-open'));
    const f = el.querySelector('input, select, button');
    if (f) setTimeout(() => f.focus({ preventScroll: true }), 60);
  }
  function closeSheet(id) {
    const el = $(id);
    el.classList.remove('is-open');
    setTimeout(() => { el.hidden = true; }, 220);
  }
  const anyOpen = () => ['card-sheet', 'move-sheet', 'ai-sheet'].some((id) => !$(id).hidden);

  async function loadNotes() {
    try {
      const d = await S.api('/.netlify/functions/notes');
      notes = (d.notes || []).slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    } catch (e) { notes = []; }
  }
  const noteOptions = (selected, none) => (none ? `<option value="">${esc(none)}</option>` : '') +
    notes.map((n) => `<option value="${esc(n.id)}"${n.id === selected ? ' selected' : ''}>${esc(n.title)}${n.source === 'meeting' ? ' · meeting' : ''}</option>`).join('');

  function openCard(card, column) {
    editing = card || null;
    $('card-sheet-title').textContent = card ? 'Edit video' : 'New video';
    $('f-title').value = card ? card.title : '';
    $('f-channel').innerHTML = channels.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    $('f-channel').value = card ? card.channel : (filter.channel || channels[0]);
    $('f-column').innerHTML = columns.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    $('f-column').value = card ? card.column : (column || 'idea');
    const chosen = new Set(card ? card.people : []);
    $('f-people').innerHTML = people().map((p) => `<button type="button" class="ch-chip" data-person="${esc(p)}" aria-pressed="${chosen.has(p)}">${esc(p)}</button>`).join('');
    $('f-due').value = card ? card.due : '';
    $('f-note').innerHTML = noteOptions(card ? card.noteId : '', 'No linked note');
    if (card && card.noteId && !notes.some((n) => n.id === card.noteId)) $('f-note').insertAdjacentHTML('beforeend', `<option value="${esc(card.noteId)}" selected>Linked note</option>`);
    $('f-notes').value = card ? card.notes : '';
    checklist = card ? card.checklist.map((x) => ({ ...x })) : [];
    renderChecklist();
    $('f-error').textContent = '';
    $('f-delete').hidden = !card;
    openSheet('card-sheet');
    if (!notes.length) loadNotes().then(() => { if (!$('card-sheet').hidden) { const v = $('f-note').value; $('f-note').innerHTML = noteOptions(v, 'No linked note'); } });
  }
  function renderChecklist() {
    $('f-check').innerHTML = checklist.map((x, i) => `<label class="${x.done ? 'is-done' : ''}"><input type="checkbox" class="ch-check" data-ci="${i}" ${x.done ? 'checked' : ''}><span>${esc(x.text)}</span><button type="button" data-cdel="${i}" aria-label="Remove ${esc(x.text)}">${IC.x}</button></label>`).join('');
    if (editing && editing.noteId) {
      $('f-check').insertAdjacentHTML('beforeend', `<a class="ch-help" href="/notes/?id=${encodeURIComponent(editing.noteId)}">Open the linked note</a>`);
    }
  }
  function addCheck() {
    const v = $('f-check-new').value.replace(/\s+/g, ' ').trim();
    if (!v) return;
    checklist.push({ text: v, done: false });
    $('f-check-new').value = '';
    renderChecklist();
    $('f-check-new').focus();
  }
  async function saveCard(e) {
    if (e) e.preventDefault();
    const card = {
      title: $('f-title').value, channel: $('f-channel').value, column: $('f-column').value,
      people: [...$('f-people').querySelectorAll('[aria-pressed="true"]')].map((b) => b.dataset.person),
      due: $('f-due').value, noteId: $('f-note').value, notes: $('f-notes').value, checklist
    };
    if (!card.title.trim()) { $('f-error').textContent = 'Give the video a title.'; $('f-title').focus(); return; }
    try {
      await act(editing ? { action: 'update', id: editing.id, card } : { action: 'create', card });
      closeSheet('card-sheet');
      if (window.ChowaniecHaptics) window.ChowaniecHaptics.tap('light');
    } catch (err) { $('f-error').textContent = err.message; }
  }

  function openMove(card) {
    editing = card;
    $('move-sheet-title').textContent = `Move “${card.title}”`;
    $('move-list').innerHTML = columns.map((c) => `<button type="button" class="ch-btn ch-btn--secondary ch-btn--block" data-moveto="${c.id}" aria-current="${c.id === card.column}">
      <span class="bd-col__dot" style="--_c:${COLORS[c.id]}"></span>${esc(c.name)}${c.id === card.column ? ' (now)' : ''}</button>`).join('') +
      `<button type="button" class="ch-btn ch-btn--ghost ch-btn--block bd-danger" data-delete="${card.id}">Delete video</button>`;
    openSheet('move-sheet');
  }
  async function moveTo(card, column, pos) {
    if (!card) return;
    // Show it moved right away; the server's answer replaces this.
    const c = board.cards.find((x) => x.id === card.id);
    if (c) { c.column = column; c.pos = pos == null ? -1 : pos - 0.5; render(); }
    await act({ action: 'move', id: card.id, column, pos: pos == null ? 0 : pos }).catch(() => {});
    if (column === 'posted' && window.ChowaniecPolish && window.ChowaniecPolish.celebrate) window.ChowaniecPolish.celebrate('list');
  }
  async function removeCard(card) {
    if (!card || !window.confirm(`Delete “${card.title}”?`)) return;
    await act({ action: 'delete', id: card.id }).catch(() => {});
  }

  // ---------- AI: update from meeting notes ----------
  async function openAi() {
    $('ai-step-pick').hidden = false;
    $('ai-step-review').hidden = true;
    $('ai-error').textContent = '';
    $('ai-note').innerHTML = '<option value="">Loading notes…</option>';
    openSheet('ai-sheet');
    await loadNotes();
    const meetings = notes.filter((n) => n.source === 'meeting');
    $('ai-note').innerHTML = notes.length ? noteOptions((meetings[0] || notes[0]).id) : '<option value="">No notes yet</option>';
  }
  async function readNotes() {
    const id = $('ai-note').value;
    if (!id) return;
    const btn = $('ai-read');
    btn.disabled = true;
    btn.textContent = 'Reading…';
    $('ai-error').textContent = '';
    try {
      const data = await S.api(API, { method: 'POST', body: { action: 'ai-sync', noteId: id } });
      proposals = data.proposals || [];
      proposalNote = id;
      $('ai-summary').textContent = (data.summary ? data.summary + ' ' : '') + (proposals.length ? 'Untick anything you don’t want.' : 'Nothing on the board needs to change.');
      $('ai-proposals').innerHTML = proposals.map((p, i) => `<label class="bd-prop"><input type="checkbox" data-prop="${i}" checked>
        <span><b>${p.type === 'move' ? `Move “${esc(p.title)}” ${IC.arrow} <em>${esc(colName(p.column))}</em>` : `New video: “${esc(p.title)}” in <em>${esc(colName(p.column))}</em>`}</b>
        <small>${esc(p.reason || '')}${p.people && p.people.length ? ' · ' + esc(p.people.join(', ')) : ''}${p.due ? ' · ' + esc(fmtDate(p.due)) : ''}</small></span></label>`).join('');
      $('ai-apply').hidden = !proposals.length;
      updateApply();
      $('ai-step-pick').hidden = true;
      $('ai-step-review').hidden = false;
    } catch (e) {
      $('ai-error').textContent = e.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Read the notes';
    }
  }
  function updateApply() {
    const n = $('ai-proposals').querySelectorAll('input:checked').length;
    $('ai-apply').disabled = !n;
    $('ai-apply').textContent = n ? `Apply ${n === 1 ? 'change' : n + ' changes'}` : 'Nothing to apply';
  }
  async function applyAi() {
    const chosen = [...$('ai-proposals').querySelectorAll('input:checked')].map((b) => proposals[Number(b.dataset.prop)]);
    if (!chosen.length) return;
    try {
      const data = await act({ action: 'apply', proposals: chosen, noteId: proposalNote });
      closeSheet('ai-sheet');
      S.toast(`Board updated: ${data.applied} change${data.applied === 1 ? '' : 's'}`);
    } catch (e) { /* toast shown */ }
  }

  // ---------- dragging (mouse: drag; touch: hold 300 ms, then drag) ----------
  function startDrag(cardEl, e) {
    const card = board.cards.find((c) => c.id === cardEl.dataset.id);
    if (!card) return;
    const r = cardEl.getBoundingClientRect();
    const ghost = cardEl.cloneNode(true);
    ghost.classList.add('bd-drag');
    ghost.style.width = r.width + 'px';
    document.body.appendChild(ghost);
    const slot = document.createElement('div');
    slot.className = 'bd-slot';
    slot.style.height = r.height + 'px';
    cardEl.classList.add('is-ghosted');
    cardEl.style.display = 'none';
    cardEl.parentNode.insertBefore(slot, cardEl);
    dragging = { card, el: cardEl, ghost, slot, dx: e.clientX - r.left, dy: e.clientY - r.top, col: card.column, x: e.clientX, y: e.clientY };
    document.body.classList.add('bd-dragging');
    if (window.ChowaniecHaptics) window.ChowaniecHaptics.tap('medium');
    moveDrag(e);
    autoScroll();
  }
  function moveDrag(e) {
    const d = dragging;
    if (!d) return;
    d.x = e.clientX; d.y = e.clientY;
    d.ghost.style.left = (e.clientX - d.dx) + 'px';
    d.ghost.style.top = (e.clientY - d.dy) + 'px';
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const colEl = under && under.closest('.bd-col');
    document.querySelectorAll('.bd-col.is-target').forEach((c) => c.classList.toggle('is-target', c === colEl));
    if (!colEl) return;
    colEl.classList.add('is-target');
    const list = colEl.querySelector('.bd-cards');
    const empty = list.querySelector('.bd-empty');
    if (empty) empty.remove();
    const cards = [...list.querySelectorAll('.bd-card:not(.is-ghosted)')];
    const before = cards.find((c) => { const b = c.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; });
    if (before) { if (d.slot.nextSibling !== before) list.insertBefore(d.slot, before); }
    else if (list.lastElementChild !== d.slot) list.appendChild(d.slot);
    d.col = colEl.dataset.col;
  }
  function autoScroll() {
    if (!dragging) return;
    const box = $('board');
    const r = box.getBoundingClientRect();
    if (box.scrollWidth > box.clientWidth) {
      if (dragging.x < r.left + 40) box.scrollLeft -= 12;
      else if (dragging.x > r.right - 40) box.scrollLeft += 12;
    }
    if (dragging.y < 70) window.scrollBy(0, -10);
    else if (dragging.y > window.innerHeight - 70) window.scrollBy(0, 10);
    requestAnimationFrame(autoScroll);
  }
  function endDrag(cancel) {
    const d = dragging;
    if (!d) return;
    dragging = null;
    document.body.classList.remove('bd-dragging');
    document.querySelectorAll('.bd-col.is-target').forEach((c) => c.classList.remove('is-target'));
    d.ghost.remove();
    const list = d.slot.parentNode;
    const pos = list ? [...list.children].filter((c) => c === d.slot || (c.classList.contains('bd-card') && !c.classList.contains('is-ghosted'))).indexOf(d.slot) : 0;
    d.slot.remove();
    d.el.style.display = '';
    d.el.classList.remove('is-ghosted');
    if (cancel) { render(); return; }
    // Position among all cards in that column (filtered-out cards keep their order after the visible ones).
    const unchanged = d.col === d.card.column && pos === board.cards.filter((c) => c.column === d.col && visible(c)).sort((a, b) => a.pos - b.pos).indexOf(d.card);
    if (unchanged) { render(); return; }
    moveTo(d.card, d.col, pos);
  }

  function bindDrag() {
    const box = $('board');
    let press = null;
    box.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.bd-card');
      if (!el || e.target.closest('button') || e.button > 0) return;
      press = { el, id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', timer: 0, started: false };
      if (press.touch) {
        el.classList.add('is-pressing');
        press.timer = setTimeout(() => { if (press && !press.started) { press.started = true; el.classList.remove('is-pressing'); startDrag(el, { clientX: press.x, clientY: press.y }); } }, 300);
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (!press || e.pointerId !== press.id) return;
      const far = Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8;
      if (!press.started) {
        if (press.touch) { if (far) { clearTimeout(press.timer); press.el.classList.remove('is-pressing'); press = null; } else { press.x = e.clientX; press.y = e.clientY; } return; }
        if (!far) return;
        press.started = true;
        startDrag(press.el, { clientX: press.x, clientY: press.y });
      }
      moveDrag(e);
    });
    const up = (e) => {
      if (!press || (e && e.pointerId !== press.id)) return;
      clearTimeout(press.timer);
      press.el.classList.remove('is-pressing');
      const p = press;
      press = null;
      if (p.started) endDrag(e && e.type === 'pointercancel');
      else if (!p.touch || (e && e.type === 'pointerup')) {
        const card = board.cards.find((c) => c.id === p.el.dataset.id);
        if (card) openCard(card);
      }
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    // While dragging on a touch screen, the page must not scroll under your finger.
    document.addEventListener('touchmove', (e) => { if (dragging) e.preventDefault(); }, { passive: false });
    box.addEventListener('contextmenu', (e) => { if (e.target.closest('.bd-card')) e.preventDefault(); });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dragging) endDrag(true); });
    // Keyboard: Enter opens a card; Shift+arrows move it.
    box.addEventListener('keydown', (e) => {
      const el = e.target.closest('.bd-card');
      if (!el) return;
      const card = board.cards.find((c) => c.id === el.dataset.id);
      if (!card) return;
      if (e.key === 'Enter') { e.preventDefault(); openCard(card); }
      if (e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        const i = columns.findIndex((c) => c.id === card.column) + (e.key === 'ArrowRight' ? 1 : -1);
        if (columns[i]) moveTo(card, columns[i].id, 0).then(() => { const again = document.querySelector(`.bd-card[data-id="${card.id}"]`); if (again) again.focus(); });
      }
    });
  }

  // ---------- start ----------
  function start() {
    bindDrag();
    $('btn-new').addEventListener('click', () => openCard(null));
    $('btn-ai').addEventListener('click', openAi);
    $('card-form').addEventListener('submit', saveCard);
    $('f-cancel').addEventListener('click', () => closeSheet('card-sheet'));
    $('f-delete').addEventListener('click', () => { const c = editing; closeSheet('card-sheet'); removeCard(c); });
    $('f-check-add').addEventListener('click', addCheck);
    $('f-check-new').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCheck(); } });
    $('f-check').addEventListener('change', (e) => { const b = e.target.closest('[data-ci]'); if (b) { checklist[Number(b.dataset.ci)].done = b.checked; renderChecklist(); } });
    $('f-check').addEventListener('click', (e) => { const b = e.target.closest('[data-cdel]'); if (b) { e.preventDefault(); checklist.splice(Number(b.dataset.cdel), 1); renderChecklist(); } });
    $('f-people').addEventListener('click', (e) => { const b = e.target.closest('[data-person]'); if (b) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); });
    $('filters').addEventListener('click', (e) => {
      const b = e.target.closest('[data-filter]');
      if (!b) return;
      const k = b.dataset.filter, v = b.dataset.value;
      filter[k] = filter[k] === v && k === 'person' ? '' : v;
      renderFilters();
      render();
    });
    $('board').addEventListener('click', (e) => {
      const m = e.target.closest('[data-more]');
      if (m) { const card = board.cards.find((c) => c.id === m.dataset.more); if (card) openMove(card); }
    });
    $('move-list').addEventListener('click', (e) => {
      const b = e.target.closest('[data-moveto]');
      const del = e.target.closest('[data-delete]');
      const card = editing;
      if (b) { closeSheet('move-sheet'); if (card && b.dataset.moveto !== card.column) moveTo(card, b.dataset.moveto, 0); }
      if (del) { closeSheet('move-sheet'); removeCard(card); }
    });
    $('ai-read').addEventListener('click', readNotes);
    $('ai-apply').addEventListener('click', applyAi);
    $('ai-proposals').addEventListener('change', updateApply);
    document.querySelectorAll('.ch-sheet').forEach((sheet) => {
      sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('[data-close-sheet]')) closeSheet(sheet.id); });
      sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(sheet.id); });
    });
    const deepCard = new URLSearchParams(location.search).get('card');
    load().then(() => {
      // /board/?card=<id> (from the Calendar or Bob) opens that video.
      const card = deepCard && board.cards.find((c) => c.id === deepCard);
      if (card) openCard(card);
    });
    // Pick up other people's changes every 5 seconds while the page is open (not mid-drag or mid-edit).
    setInterval(() => { if (!document.hidden && !dragging && !busy && !anyOpen()) load(true); }, 5000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(true); });
    if (new URLSearchParams(location.search).get('new')) openCard(null);
  }
  S.whenSignedIn(start);

  window.ContentBoard = { state: () => board, filter: () => filter };
})();
