// Trip photo album: every photo and video shared in a chat (?room=, default the trip chat), grouped by day, with a
// full-screen viewer, a slideshow of a day's photos, and "Save" for one photo, one day or everything.
// The list comes from /.netlify/functions/group?album=1; photos and videos load with the sign-in cookie.
(function () {
  'use strict';
  const API = '/.netlify/functions/group';
  const user = window.getChowaniecUser && window.getChowaniecUser();
  if (!user || !user.key) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tr = (s) => (window.ChowaniecI18n && window.ChowaniecI18n.t ? window.ChowaniecI18n.t(s) : s);
  const pl = () => document.documentElement.lang === 'pl' || (function () { try { return localStorage.getItem('chowaniec_lang') === 'pl'; } catch (e) { return false; } })();
  const locale = () => (pl() ? 'pl-PL' : undefined);

  let room = 'vacation';
  try { room = new URLSearchParams(location.search).get('room') || 'vacation'; } catch (e) { /* ignore */ }
  const TRIP = room === 'vacation';
  const TZ = TRIP ? 'America/Santo_Domingo' : undefined;
  $('al-back').href = `/group/?room=${encodeURIComponent(room)}`;
  if (!TRIP) { $('al-h').textContent = 'Chat photos'; document.title = 'Chat photos'; }

  const mediaUrl = (id) => `${API}?media=${encodeURIComponent(id)}&room=${encodeURIComponent(room)}`;
  const videoUrl = (id) => `${API}?video=${encodeURIComponent(id)}&room=${encodeURIComponent(room)}`;
  const dayOf = (iso) => {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); }
    catch (e) { return String(iso).slice(0, 10); }
  };
  const fmtDay = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString(locale(), { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const fmtTime = (iso) => new Date(iso).toLocaleString(locale(), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: TZ });
  const fmtDur = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const between = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);

  // Trip dates (saved by the trip card in the chat), for "Day 2 of 8" under each day.
  let trip = null;
  try { trip = JSON.parse(localStorage.getItem('chowaniec_trip_info') || 'null'); } catch (e) { trip = null; }
  function tripDay(day) {
    if (!TRIP || !trip || !trip.start) return '';
    const end = trip.end || trip.start;
    if (day < trip.start || day > end) return '';
    return `Day ${between(trip.start, day) + 1} of ${between(trip.start, end) + 1}`;
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $('al-toast');
    t.textContent = tr(msg);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
  }

  let items = [];          // newest first
  let groups = [];         // [{ day, items }] newest day first

  const ICON_PLAY = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>';
  const ICON_SHOW = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="m10 9 5 3-5 3z" fill="currentColor"/></svg>';
  const ICON_SAVE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_FILM = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="m10 9 5 3-5 3z" fill="currentColor"/></svg>';

  function tileHtml(it) {
    const i = items.indexOf(it);
    const label = `${it.video ? 'Video' : 'Photo'} from ${it.user}`;
    if (it.video) {
      const inner = it.video.poster ? `<img src="${esc(mediaUrl(it.video.poster))}" alt="" loading="lazy" decoding="async">` : `<span class="noposter">${ICON_FILM}</span>`;
      return `<button type="button" class="al-tile" data-i="${i}" aria-label="${esc(label)}">${inner}<span class="vb">${ICON_PLAY}${fmtDur(it.video.duration)}</span></button>`;
    }
    return `<button type="button" class="al-tile" data-i="${i}" aria-label="${esc(label)}"><img src="${esc(mediaUrl(it.image))}" alt="" loading="lazy" decoding="async"></button>`;
  }

  function render(complete) {
    const n = items.length;
    const photos = items.filter((x) => x.image).length;
    const vids = n - photos;
    $('al-count').textContent = n ? [photos ? `${photos} ${photos === 1 ? 'photo' : 'photos'}` : '', vids ? `${vids} ${vids === 1 ? 'video' : 'videos'}` : ''].filter(Boolean).join(' · ') : '';
    $('al-saveall').hidden = !n;
    if (!n) {
      $('al-today').innerHTML = '';
      $('al-days').innerHTML = `<p class="al-empty">${TRIP ? 'Photos and videos sent in the trip chat will show up here, sorted by day.' : 'Photos and videos sent in this chat will show up here.'}</p>`;
      return;
    }
    // "Today" banner (or the latest day) with a slideshow button.
    const first = groups[0];
    const cover = first.items.find((x) => x.image) || first.items.find((x) => x.video && x.video.poster);
    const isToday = first.day === dayOf(new Date().toISOString());
    const coverSrc = cover ? mediaUrl(cover.image || cover.video.poster) : '';
    const firstPhotos = first.items.filter((x) => x.image).length;
    $('al-today').innerHTML = firstPhotos ? `<div class="al-today">${coverSrc ? `<img src="${esc(coverSrc)}" alt="">` : ''}<div class="in"><div class="tx"><b>${isToday ? 'Best of today' : 'Latest day'}</b><span>${esc(fmtDay(first.day))}</span></div><button type="button" class="al-pill solid" data-show="${esc(first.day)}">${ICON_SHOW}<span>Slideshow</span></button></div></div>` : '';
    $('al-days').innerHTML = groups.map((g) => {
      const td = tripDay(g.day);
      const hasPhotos = g.items.some((x) => x.image);
      return `<section class="al-day"><div class="al-day-h"><h2>${esc(fmtDay(g.day))}${td ? `<small>${td}</small>` : ''}</h2>` +
        (hasPhotos ? `<button type="button" class="al-pill" data-show="${esc(g.day)}" aria-label="Slideshow of ${esc(fmtDay(g.day))}">${ICON_SHOW}<span>Slideshow</span></button>` : '') +
        `<button type="button" class="al-pill" data-saveday="${esc(g.day)}" aria-label="Save ${esc(fmtDay(g.day))}">${ICON_SAVE}<span>Save</span></button></div>` +
        `<div class="al-grid">${g.items.map(tileHtml).join('')}</div></section>`;
    }).join('') + (complete ? '' : '<p class="al-empty">Showing the most recent photos.</p>');
  }

  const SAVED = `chowaniec_saved_${String(user.name || '').toLowerCase()}_album_${room}`;
  async function load() {
    try {
      const res = await fetch(`${API}?album=1&room=${encodeURIComponent(room)}`, { headers: { 'X-Chowaniec-Key': user.key }, cache: 'no-store' });
      if (res.status === 401 || res.status === 403) { $('al-days').innerHTML = '<p class="al-empty">You’re not in this chat.</p>'; return; }
      if (!res.ok) throw new Error('bad');
      const data = await res.json();
      try { localStorage.setItem(SAVED, JSON.stringify(data)); } catch (e) { /* storage full */ }
      show(data);
    } catch (e) {
      // No connection: the album as this phone last saw it (photos already opened are saved too).
      if (items.length) return;
      try { const old = JSON.parse(localStorage.getItem(SAVED) || 'null'); if (old && (old.items || []).length) { show(old); return; } } catch (x) { /* nothing usable */ }
      $('al-days').innerHTML = '<p class="al-empty">Couldn’t load the photos. Check your connection and try again.</p>';
    }
  }
  function show(data) {
      items = (data.items || []).slice().sort((a, b) => (a.id < b.id ? 1 : -1));
      const byDay = new Map();
      items.forEach((it) => { const d = dayOf(it.createdAt); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(it); });
      groups = [...byDay.entries()].map(([day, list]) => ({ day, items: list }));
      render(data.complete !== false);
  }

  // ---------- viewer & slideshow ----------
  const view = { list: [], i: 0, show: false, paused: false, timer: null };
  function openViewer(list, i, show) {
    view.list = list; view.i = i; view.show = !!show; view.paused = false;
    $('al-viewer').hidden = false;
    document.body.style.overflow = 'hidden';
    $('al-v-show').hidden = !view.show;
    paint(true);
    $('al-v-close').focus();
  }
  function closeViewer() {
    clearTimeout(view.timer);
    $('al-v-stage').innerHTML = '';
    $('al-viewer').hidden = true;
    document.body.style.overflow = '';
  }
  function paint(first) {
    clearTimeout(view.timer);
    const it = view.list[view.i];
    if (!it) return;
    const stage = $('al-v-stage');
    if (it.video) {
      stage.innerHTML = `<video src="${esc(videoUrl(it.video.id))}"${it.video.poster ? ` poster="${esc(mediaUrl(it.video.poster))}"` : ''} controls playsinline autoplay></video>`;
    } else {
      stage.innerHTML = `<img src="${esc(mediaUrl(it.image))}" alt="${esc(`Photo from ${it.user}`)}"${view.show && !first ? ' class="fade"' : ''}>`;
    }
    $('al-v-who').textContent = it.user;
    $('al-v-when').textContent = fmtTime(it.createdAt);
    $('al-v-text').textContent = it.text && !/^(📷|🎬)?\s*$/.test(it.text) ? it.text : '';
    $('al-v-prev').hidden = view.list.length < 2;
    $('al-v-next').hidden = view.list.length < 2;
    $('al-v-pos').textContent = `${view.i + 1} / ${view.list.length}`;
    $('al-v-pause-t').textContent = tr(view.paused ? 'Play' : 'Pause');
    // Preload the next photo so the slideshow doesn't flash.
    const next = view.list[(view.i + 1) % view.list.length];
    if (next && next.image) { const im = new Image(); im.src = mediaUrl(next.image); }
    if (view.show && !view.paused) view.timer = setTimeout(() => step(1), 4500);
  }
  function step(d) {
    if (!view.list.length) return;
    view.i = (view.i + d + view.list.length) % view.list.length;
    paint(false);
  }

  // ---------- saving ----------
  async function fetchBlob(it) {
    if (it.image) {
      const r = await fetch(mediaUrl(it.image), { headers: { 'X-Chowaniec-Key': user.key } });
      if (!r.ok) throw new Error('bad');
      return r.blob();
    }
    // Videos come in parts: ask for each range until we have the whole file.
    const parts = [];
    let from = 0;
    let total = Infinity;
    let type = it.video.type || 'video/mp4';
    while (from < total) {
      const r = await fetch(videoUrl(it.video.id), { headers: { 'X-Chowaniec-Key': user.key, Range: `bytes=${from}-` } });
      if (!r.ok) throw new Error('bad');
      type = (r.headers.get('content-type') || type).split(';')[0];
      const buf = await r.arrayBuffer();
      if (!buf.byteLength) break;
      parts.push(buf);
      const cr = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
      total = cr ? Number(cr[1]) : from + buf.byteLength;
      from += buf.byteLength;
      if (r.status === 200) break;
    }
    return new Blob(parts, { type });
  }
  const extOf = (type) => ({ 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/mp4': 'mp4' }[type] || (type.startsWith('video/') ? 'mp4' : 'jpg'));
  const fileName = (it, blob) => `chowaniec-${dayOf(it.createdAt)}-${it.id.slice(-8)}.${extOf(blob.type)}`;

  async function save(list, btn) {
    if (!list.length) return;
    if (btn) btn.disabled = true;
    toast(list.length === 1 ? 'Getting it ready…' : `Getting ${list.length} ready…`);
    try {
      const files = [];
      for (const it of list) {
        try { const b = await fetchBlob(it); files.push(new File([b], fileName(it, b), { type: b.type })); } catch (e) { /* skip one that fails */ }
      }
      if (!files.length) throw new Error('none');
      // Phones: the share sheet, where "Save image" puts them in the photo library.
      if (navigator.canShare && navigator.share && navigator.canShare({ files })) {
        try {
          await navigator.share({ files });
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;
        }
      }
      // Computers: plain downloads, one after the other.
      for (const f of files) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(f);
        a.download = f.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        await new Promise((r) => setTimeout(r, 350));
      }
      toast(files.length === 1 ? 'Saved to your downloads.' : `${files.length} saved to your downloads.`);
    } catch (e) {
      toast('Couldn’t save right now. Try again in a moment.');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // ---------- events ----------
  document.addEventListener('click', (e) => {
    const tile = e.target.closest('.al-tile');
    if (tile) { openViewer(items, Number(tile.dataset.i), false); return; }
    const show = e.target.closest('[data-show]');
    if (show) {
      const g = groups.find((x) => x.day === show.dataset.show);
      const photos = g ? g.items.filter((x) => x.image).slice().reverse() : [];
      if (photos.length) openViewer(photos, 0, true);
      return;
    }
    const sd = e.target.closest('[data-saveday]');
    if (sd) { const g = groups.find((x) => x.day === sd.dataset.saveday); if (g) save(g.items.slice().reverse(), sd); return; }
  });
  $('al-saveall').addEventListener('click', (e) => save(items.slice().reverse(), e.currentTarget));
  $('al-v-close').addEventListener('click', closeViewer);
  $('al-v-prev').addEventListener('click', () => step(-1));
  $('al-v-next').addEventListener('click', () => step(1));
  $('al-v-save').addEventListener('click', (e) => { const it = view.list[view.i]; if (it) save([it], e.currentTarget); });
  $('al-v-pause').addEventListener('click', () => { view.paused = !view.paused; paint(true); });
  document.addEventListener('keydown', (e) => {
    if ($('al-viewer').hidden) return;
    if (e.key === 'Escape') closeViewer();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
  });
  // Swipe left/right in the viewer.
  let sx = null;
  $('al-v-stage').addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  $('al-v-stage').addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx;
    sx = null;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
  });

  load();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && $('al-viewer').hidden) load(); });
})();
