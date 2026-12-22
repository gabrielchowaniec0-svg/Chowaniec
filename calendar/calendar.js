// Chowaniec Calendar: month view, a list of what's coming up, and add/edit/delete.
(function () {
    'use strict';
    const API = '/.netlify/functions/calendar';
    const $ = (id) => document.getElementById(id);
    const state = { user: null, today: null, month: null, selected: null, events: [], rooms: [], editing: null, flash: null, linked: [], showLinked: true };
    const LINKED_PREF = 'chowaniec_cal_show_linked';
    try { state.showLinked = localStorage.getItem(LINKED_PREF) !== '0'; } catch (e) { /* storage blocked */ }

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const icons = () => { try { window.lucide && window.lucide.createIcons(); } catch (e) { /* ignore */ } };
    const svg = (d, w = 16) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const IC = {
        cake: svg('<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1M2 21h20M7 8v3M12 8v3M17 8v3M7 4h.01M12 4h.01M17 4h.01"/>'),
        here: svg('<path d="M21.8 10A10 10 0 1 1 17 3.34"/><path d="m9 11 3 3L22 4"/>'),
        car: svg('<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>'),
        wait: svg('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
        bell: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
        hourglass: svg('<path d="M5 22h14M5 2h14M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/>'),
        video: svg('<path d="m16 13 5.22 3.48a.5.5 0 0 0 .78-.42V7.87a.5.5 0 0 0-.76-.43L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>'),
        note: svg('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 13h4M10 17h4"/>'),
        plus: svg('<path d="M5 12h14M12 5v14"/>'),
        off: svg('<path d="M12 20h.01M8.5 16.43a5 5 0 0 1 7 0M5 12.86a10 10 0 0 1 5.17-2.69M19 12.86a10 10 0 0 0-2.01-1.53M2 8.82a15 15 0 0 1 4.18-2.65M22 8.82a15 15 0 0 0-11.29-3.76M2 2l20 20"/>', 18)
    };
    const getUser = () => (typeof window.getChowaniecUser === 'function' ? window.getChowaniecUser() : null);

    function toast(msg) {
        const t = $('toast');
        t.textContent = msg;
        t.classList.remove('gone');
        clearTimeout(toast.t);
        toast.t = setTimeout(() => t.classList.add('gone'), 3200);
    }

    async function api(url, opts) {
        const o = opts || {};
        const user = getUser();
        if (!user || !user.key) { $('signin-modal').classList.remove('gone'); throw new Error('Please sign in again.'); }
        const headers = { 'X-Chowaniec-Key': user.key };
        if (o.body !== undefined) headers['Content-Type'] = 'application/json';
        let res;
        try {
            res = await fetch(url, { method: o.method || 'GET', headers, body: o.body !== undefined ? JSON.stringify(o.body) : undefined, cache: 'no-store' });
        } catch (e) { throw Object.assign(new Error('Could not reach the server. Check your connection.'), { offline: true }); }
        let data = {};
        try { data = await res.json(); } catch (e) { data = {}; }
        if (res.status === 401) { $('signin-modal').classList.remove('gone'); throw new Error('Please sign in again.'); }
        if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status}).`);
        return data;
    }

    // ---- dates (all plain YYYY-MM-DD strings, the family's local days) ----
    const pad = (n) => String(n).padStart(2, '0');
    const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
    const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return { y, m: m - 1, d }; };
    const dow = (s) => new Date(`${s}T12:00:00Z`).getUTCDay();
    const monthName = (y, m) => new Date(Date.UTC(y, m, 1, 12)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const dayLabel = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
    const timeLabel = (t) => { if (!t) return 'All day'; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`; };
    const whenLabel = (e) => (e.time ? `${timeLabel(e.time)}${e.endTime ? ` – ${timeLabel(e.endTime)}` : ''}` : 'All day');
    const roomName = (id) => { const r = state.rooms.find((x) => x.id === id); return r ? r.name : ''; };

    function monthRange() {
        const { y, m } = state.month;
        const first = ymd(y, m, 1);
        const start = new Date(`${first}T12:00:00Z`);
        start.setUTCDate(1 - start.getUTCDay());
        const end = new Date(start);
        end.setUTCDate(start.getUTCDate() + 41);
        return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
    }

    let loadTurn = 0;
    async function load() {
        const { from, to } = monthRange();
        const upcomingEnd = new Date(`${state.today}T12:00:00Z`);
        upcomingEnd.setUTCDate(upcomingEnd.getUTCDate() + 60);
        const hi = upcomingEnd.toISOString().slice(0, 10) > to ? upcomingEnd.toISOString().slice(0, 10) : to;
        const lo = from < state.today ? from : state.today;
        const turn = ++loadTurn;
        const data = await api(`${API}?from=${lo}&to=${hi}&linked=1`);
        if (turn !== loadTurn) return;   // another month was opened meanwhile: its answer wins
        state.events = data.events || [];
        state.linked = data.linked || [];
        state.today = data.today || state.today;
        saveCache();
        showOffline(null);
    }

    // ---- offline: keep the last calendar we saw on this device and show it with a calm banner ----
    const cacheKey = () => `chowaniec_cal_cache_${(state.user && state.user.name) || ''}`;
    function saveCache() {
        try { localStorage.setItem(cacheKey(), JSON.stringify({ events: state.events, linked: state.linked, rooms: state.rooms, today: state.today, at: Date.now() })); } catch (e) { /* storage full or blocked */ }
    }
    function readCache() { try { return JSON.parse(localStorage.getItem(cacheKey()) || 'null'); } catch (e) { return null; } }
    function showOffline(cache) {
        const el = $('cal-offline');
        if (!el) return;
        if (!cache && cache !== false) { el.classList.add('gone'); return; }
        const at = cache && cache.at ? new Date(cache.at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
        el.innerHTML = `${IC.off}<span class="ch-banner__text"><b>You’re offline.</b> ${cache ? `Showing the calendar as it was on ${esc(at)}. Changes will work again once you’re back online.` : 'The calendar will load as soon as you’re back online.'}</span><button type="button" class="ch-btn ch-btn--secondary" data-retry>Try again</button>`;
        el.classList.remove('gone');
    }
    const localToday = () => { const d = new Date(); return ymd(d.getFullYear(), d.getMonth(), d.getDate()); };

    // ---- birthdays (from Settings > Birthdays) show up as all-day entries and a countdown ----
    function birthdayEvents() {
        const out = [];
        const { from } = monthRange();
        const start = new Date(`${from}T12:00:00Z`).getUTCFullYear();
        (state.bdays || []).forEach((b) => {
            [start, start + 1].forEach((yr) => {
                const date = ymd(yr, b.month - 1, b.day);
                out.push({ id: `bday-${b.name}-${date}`, virtual: true, title: `${b.name}’s birthday`, date, time: null, room: 'everyone', turns: b.year ? yr - b.year : null });
            });
        });
        return out;
    }
    const allEvents = () => state.events.concat(birthdayEvents().filter((b) => !state.events.some((e) => e.id === b.id)));

    // ---- linked items: note reminders, note countdowns and content-board videos, in their own colours ----
    const LINK_META = {
        reminder: { icon: 'bell', label: 'Reminder' },
        countdown: { icon: 'hourglass', label: 'Countdown' },
        video: { icon: 'video', label: 'Video due' }
    };
    const shownLinked = () => (state.showLinked ? state.linked.filter((l) => LINK_META[l.kind]) : []);
    function linkedCard(l) {
        const meta = LINK_META[l.kind];
        const when = l.time ? timeLabel(l.time) : 'All day';
        return `<a class="ev lk lk-${l.kind}${l.done ? ' lk-done' : ''}" href="${esc(l.url)}" data-linked="${esc(l.id)}">
            <span class="lk-ic" aria-hidden="true">${IC[meta.icon]}</span>
            <span class="lk-body"><span class="lk-kind">${esc(meta.label)}</span><span class="lk-title">${esc(l.title)}</span>
            <span class="lk-sub">${esc(when)}${l.sub ? ` · ${esc(l.sub)}` : ''}</span></span></a>`;
    }
    const sortKey = (e) => `${e.date} ${e.time || ''}`;

    function renderBirthdayStrip() {
        const el = $('bday-strip');
        if (!el) return;
        const P = window.ChowaniecPolish;
        const soon = (state.bdays || []).map((b) => ({ b, d: P ? P.daysUntil(b, new Date(`${state.today}T12:00:00`)) : 999 })).filter((x) => x.d <= 45).sort((a, b) => a.d - b.d).slice(0, 3);
        el.classList.toggle('gone', !soon.length);
        el.innerHTML = soon.map(({ b, d }) => `<span class="bd-chip" aria-label="${esc(b.name)}’s birthday ${d === 0 ? 'is today' : d === 1 ? 'is tomorrow' : `is in ${d} days`}"><span class="bd-ic">${IC.cake}</span>${esc(b.name)} <b>${d === 0 ? 'today!' : d === 1 ? 'tomorrow' : `in ${d} days`}</b></span>`).join('');
    }

    function render() {
        const { y, m } = state.month;
        $('month-title').textContent = monthName(y, m);
        const { from } = monthRange();
        const byDay = {};
        allEvents().forEach((e) => { (byDay[e.date] = byDay[e.date] || []).push(e); });
        const lkDay = {};
        shownLinked().forEach((l) => { (lkDay[l.date] = lkDay[l.date] || []).push(l); });
        let html = '';
        const cur = new Date(`${from}T12:00:00Z`);
        for (let i = 0; i < 42; i++) {
            const s = cur.toISOString().slice(0, 10);
            const p = parse(s);
            const n = (byDay[s] || []).length;
            const lk = lkDay[s] || [];
            const ev = Math.min(n, 3);
            const lkDots = [...new Set(lk.map((l) => l.kind))].slice(0, Math.max(0, 4 - ev)).map((k) => `<i class="dot lk-dot lk-${k}"></i>`).join('');
            const cls = ['day', p.m !== m ? 'other' : '', s === state.today ? 'today' : '', s === state.selected ? 'sel' : ''].filter(Boolean).join(' ');
            html += `<button type="button" class="${cls}" data-day="${s}" aria-label="${esc(dayLabel(s))}${n ? `, ${n} event${n > 1 ? 's' : ''}` : ''}${lk.length ? `, ${lk.length} reminder${lk.length > 1 ? 's' : ''} or due date${lk.length > 1 ? 's' : ''}` : ''}"><span>${p.d}</span><span class="dots">${'<i class="dot"></i>'.repeat(ev)}${lkDots}</span></button>`;
            cur.setUTCDate(cur.getUTCDate() + 1);
        }
        $('grid').innerHTML = html;
        renderBirthdayStrip();
        renderList();
    }

    function rsvpHtml(e) {
        const r = e.rsvp || {};
        const mine = state.user && r[state.user.name];
        const names = (k) => Object.keys(r).filter((n) => r[n] === k);
        const parts = [];
        if (names('going').length) parts.push(`Going: ${names('going').map(esc).join(', ')}`);
        if (names('maybe').length) parts.push(`Maybe: ${names('maybe').map(esc).join(', ')}`);
        if (names('no').length) parts.push(`Can’t: ${names('no').map(esc).join(', ')}`);
        const btn = (k, label) => `<button type="button" class="rsvp-btn${mine === k ? ' on' : ''}" data-rsvp="${k}" data-eid="${esc(e.id)}" aria-pressed="${mine === k}">${label}</button>`;
        return `<div class="rsvp"><div class="rsvp-row">${btn('going', 'Going')}${btn('maybe', 'Maybe')}${btn('no', 'Can’t go')}</div>${parts.length ? `<div class="rsvp-who">${parts.join(' · ')}</div>` : ''}</div>`;
    }

    // Rehearsal call sheet: on the day of an event, everyone taps "On my way" / "I'm here".
    function callSheetHtml(e) {
        if (e.date !== state.today || !e.time) return '';
        const room = state.rooms.find((r) => r.id === e.room);
        const members = (room && room.members) || [];
        const c = e.checkins || {};
        const mine = state.user && c[state.user.name] && c[state.user.name].status;
        const names = (k) => Object.keys(c).filter((n) => c[n].status === k);
        const waiting = members.filter((n) => !c[n] && (!e.rsvp || e.rsvp[n] !== 'no'));
        const btn = (k, label) => `<button type="button" class="rsvp-btn${mine === k ? ' on' : ''}" data-checkin="${k}" data-eid="${esc(e.id)}" aria-pressed="${mine === k}">${label}</button>`;
        const parts = [];
        if (names('here').length) parts.push(`${IC.here}Here: ${names('here').map(esc).join(', ')}`);
        if (names('onway').length) parts.push(`${IC.car}On the way: ${names('onway').map(esc).join(', ')}`);
        if (waiting.length) parts.push(`${IC.wait}Not yet: ${waiting.map(esc).join(', ')}`);
        return `<div class="rsvp callsheet" role="group" aria-label="Call sheet for ${esc(e.title)}"><div class="rsvp-who" style="font-weight:600;margin-bottom:6px">Call sheet · today</div><div class="rsvp-row">${btn('onway', 'On my way')}${btn('here', 'I’m here')}</div>${parts.length ? `<div class="rsvp-who" style="margin-top:6px">${parts.join('<br>')}</div>` : ''}</div>`;
    }

    function eventCard(e) {
        if (e.virtual) {
            return `<div class="ev-wrap"><div class="ev bday" role="note"><span class="bd-ic">${IC.cake}</span><div class="min-w-0"><div class="font-semibold text-[15px]">${esc(e.title)}</div><div class="text-xs text-gray-500 mt-0.5">All day${e.turns ? ` · turns ${e.turns}` : ''}</div></div></div></div>`;
        }
        return `<div class="ev-wrap">${eventCardInner(e)}${rsvpHtml(e)}${callSheetHtml(e)}</div>`;
    }

    function eventCardInner(e) {
        return `<button type="button" class="ev${state.flash === e.id ? ' flash' : ''}" data-id="${esc(e.id)}">
            <div class="flex items-start justify-between gap-3">
                <div class="min-w-0"><div class="font-semibold text-[15px] truncate">${esc(e.title)}</div>
                <div class="text-xs text-gray-500 mt-0.5">${esc(whenLabel(e))}${e.location ? ` · ${esc(e.location)}` : ''}</div></div>
                <span class="shrink-0 ch-chip" style="min-height:24px;font-size:11.5px;padding:0 9px">${esc(roomName(e.room))}</span>
            </div>${e.notes ? `<div class="text-xs text-gray-400 mt-2 line-clamp-2">${esc(e.notes)}</div>` : ''}</button>`;
    }

    function renderList() {
        const list = $('list');
        let items;
        if (state.selected) {
            $('list-title').textContent = dayLabel(state.selected);
            $('show-upcoming').classList.remove('gone');
            items = allEvents().filter((e) => e.date === state.selected).concat(shownLinked().filter((l) => l.date === state.selected).map((l) => ({ ...l, linked: true })))
                .sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
            list.innerHTML = items.length ? items.map((e) => (e.linked ? linkedCard(e) : eventCard(e))).join('') : '<p class="text-sm text-gray-400 py-6 text-center">Nothing planned this day.</p>';
        } else {
            $('list-title').textContent = 'Coming up';
            $('show-upcoming').classList.add('gone');
            const soonEnd = new Date(`${state.today}T12:00:00Z`); soonEnd.setUTCDate(soonEnd.getUTCDate() + 60);
            const soonStr = soonEnd.toISOString().slice(0, 10);
            const lk = shownLinked().filter((l) => l.date >= state.today && l.date <= soonStr && !l.done).map((l) => ({ ...l, linked: true }));
            items = allEvents().filter((e) => e.date >= state.today && (!e.virtual || e.date <= soonStr)).concat(lk).sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1)).slice(0, 40);
            if (!items.length) { list.innerHTML = '<p class="text-sm text-gray-400 py-6 text-center">Nothing coming up. Tap New Event to add something.</p>'; return; }
            let last = '';
            list.innerHTML = items.map((e) => {
                const head = e.date !== last ? `<h3 class="day-head">${esc(e.date === state.today ? 'Today' : dayLabel(e.date))}</h3>` : '';
                last = e.date;
                return head + (e.linked ? linkedCard(e) : eventCard(e));
            }).join('');
        }
        icons();
    }

    // ---- form ----
    function openForm(event, date) {
        state.editing = event || null;
        $('form-title').textContent = event ? 'Edit event' : 'New event';
        $('f-title').value = event ? event.title : '';
        $('f-date').value = event ? event.date : (date || state.selected || state.today);
        const allDay = event ? !event.time : false;
        $('f-allday').checked = allDay;
        $('f-time').value = event && event.time ? event.time : (allDay ? '' : '18:00');
        $('f-end').value = event && event.endTime ? event.endTime : '';
        $('f-location').value = event ? event.location : '';
        $('f-notes').value = event ? event.notes : '';
        $('f-room').innerHTML = state.rooms.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');
        $('f-room').value = event ? event.room : 'everyone';
        $('f-remind').value = event ? (event.remind == null ? 'none' : String(event.remind)) : '60';
        $('time-row').classList.toggle('gone', allDay);
        const mine = !event || event.createdBy === (state.user && state.user.name) || (state.user && state.user.host);
        $('form-delete').classList.toggle('gone', !event || !mine);
        $('form-save').classList.toggle('gone', !mine);
        $('form-note').classList.toggle('gone', !event);
        $('form-error').classList.add('gone');
        $('form-modal').classList.remove('gone');
        icons();
        setTimeout(() => $('f-title').focus(), 50);
    }
    const closeForm = () => $('form-modal').classList.add('gone');

    async function save(ev) {
        ev.preventDefault();
        const allDay = $('f-allday').checked;
        const remind = $('f-remind').value;
        const body = {
            title: $('f-title').value, date: $('f-date').value,
            time: allDay ? null : $('f-time').value || null, endTime: allDay ? null : $('f-end').value || null,
            location: $('f-location').value, notes: $('f-notes').value, room: $('f-room').value,
            remind: remind === 'none' ? null : Number(remind)
        };
        $('form-save').disabled = true;
        try {
            const data = state.editing
                ? await api(API, { method: 'PUT', body: { id: state.editing.id, ...body } })
                : await api(API, { method: 'POST', body });
            closeForm();
            state.flash = data.event.id;
            state.selected = data.event.date;
            const p = parse(data.event.date);
            state.month = { y: p.y, m: p.m };
            await load();
            render();
            toast(data.clashes && data.clashes.length ? `Saved. Heads up: it overlaps with ${data.clashes.map((c) => c.title).join(', ')}.` : (state.editing ? 'Event saved' : 'Event added. Everyone invited was notified.'));
        } catch (e) {
            $('form-error').textContent = e.message;
            $('form-error').classList.remove('gone');
        } finally { $('form-save').disabled = false; }
    }

    async function remove() {
        if (!state.editing || !window.confirm('Delete this event for everyone?')) return;
        try {
            await api(`${API}?id=${encodeURIComponent(state.editing.id)}`, { method: 'DELETE' });
            closeForm();
            await load();
            render();
            toast('Event deleted');
        } catch (e) {
            $('form-error').textContent = e.message;
            $('form-error').classList.remove('gone');
        }
    }

    // ---- "Add to a note": a new "Plan: …" note, or a reminder line in a note you can edit ----
    async function openNotePicker() {
        const ev = state.editing;
        if (!ev) return;
        const list = $('note-list');
        $('note-event').textContent = ev.title;
        list.innerHTML = `<button type="button" class="note-pick note-new" data-note="">${IC.plus}<span class="np-body"><b>New plan note</b><span class="np-sub">“Plan: ${esc(ev.title)}” with the details and a countdown</span></span></button><div class="sk" style="height:52px" aria-hidden="true"></div>`;
        $('note-modal').classList.remove('gone');
        try {
            const data = await api('/.netlify/functions/notes');
            const me = state.user.name;
            const mine = (data.notes || []).filter((n) => !n.lockEdit || n.owner === me || state.user.host).slice(0, 25);
            list.innerHTML = list.querySelector('.note-new').outerHTML + (mine.length ? `<p class="note-sub">Or add a reminder line to</p>${mine.map((n) => `<button type="button" class="note-pick" data-note="${esc(n.id)}">${IC.note}<span class="np-body"><b>${esc(n.title)}</b><span class="np-sub">${n.owner === me ? 'Your note' : `${esc(n.owner)}’s note`}</span></span></button>`).join('')}` : '');
        } catch (err) {
            const sk = list.querySelector('.sk'); if (sk) sk.remove();
        }
    }
    async function addToNote(noteId) {
        const ev = state.editing;
        if (!ev) return;
        try {
            const data = await api(API, { method: 'POST', body: { action: 'to-note', id: ev.id, noteId: noteId || undefined } });
            $('note-modal').classList.add('gone');
            closeForm();
            const t = $('toast');
            t.innerHTML = `${data.created ? 'Plan note made' : `Added to “${esc(data.title)}”`} · <a href="${esc(data.url)}" class="underline font-semibold">Open note</a>`;
            t.classList.remove('gone');
            clearTimeout(toast.t);
            toast.t = setTimeout(() => t.classList.add('gone'), 6000);
            load().then(render).catch(() => {});
        } catch (err) { toast(err.message); }
    }

    function bind() {
        $('btn-new').addEventListener('click', () => openForm(null));
        bindSwipe();
        $('prev').addEventListener('click', () => shift(-1));
        $('next').addEventListener('click', () => shift(1));
        $('show-upcoming').addEventListener('click', () => { state.selected = null; render(); });
        $('grid').addEventListener('click', (e) => {
            if ($('grid').dataset.swiped) return;   // the end of a swipe, not a tap on a day
            const b = e.target.closest('[data-day]');
            if (!b) return;
            state.selected = state.selected === b.dataset.day ? null : b.dataset.day;
            const p = parse(b.dataset.day);
            if (p.m !== state.month.m) { state.month = { y: p.y, m: p.m }; load().catch(() => {}).then(render); } else render();
        });
        $('list').addEventListener('click', async (e) => {
            const r = e.target.closest('[data-rsvp]');
            if (r) {
                const ev = state.events.find((x) => x.id === r.dataset.eid);
                const mine = ev && (ev.rsvp || {})[state.user.name];
                const response = mine === r.dataset.rsvp ? '' : r.dataset.rsvp;
                try {
                    const data = await api(API, { method: 'POST', body: { action: 'rsvp', id: r.dataset.eid, response } });
                    state.events = state.events.map((x) => (x.id === data.event.id ? data.event : x));
                    renderList();
                    if (data.clashes && data.clashes.length) toast(`Heads up: that overlaps with ${data.clashes.map((c) => c.title).join(', ')}.`);
                } catch (err) { toast(err.message); }
                return;
            }
            const ck = e.target.closest('[data-checkin]');
            if (ck) {
                const ev = state.events.find((x) => x.id === ck.dataset.eid);
                const mine = ev && ev.checkins && ev.checkins[state.user.name] && ev.checkins[state.user.name].status;
                const status = mine === ck.dataset.checkin ? 'clear' : ck.dataset.checkin;
                try {
                    const data = await api(API, { method: 'POST', body: { action: 'checkin', id: ck.dataset.eid, status } });
                    state.events = state.events.map((x) => (x.id === data.event.id ? data.event : x));
                    renderList();
                    if (window.ChowaniecHaptics) window.ChowaniecHaptics.tap('light');
                } catch (err) { toast(err.message); }
                return;
            }
            const b = e.target.closest('[data-id]');
            const found = b && state.events.find((x) => x.id === b.dataset.id);
            if (found) openForm(found);
        });
        $('form').addEventListener('submit', save);
        $('form-close').addEventListener('click', closeForm);
        $('form-delete').addEventListener('click', remove);
        $('form-note').addEventListener('click', openNotePicker);
        $('note-close').addEventListener('click', () => $('note-modal').classList.add('gone'));
        $('note-list').addEventListener('click', (e) => {
            const b = e.target.closest('[data-note]');
            if (b) addToNote(b.dataset.note);
        });
        $('f-linked').checked = state.showLinked;
        $('f-linked').addEventListener('change', () => {
            state.showLinked = $('f-linked').checked;
            try { localStorage.setItem(LINKED_PREF, state.showLinked ? '1' : '0'); } catch (e) { /* storage blocked */ }
            render();
        });
        $('f-allday').addEventListener('change', () => {
            $('time-row').classList.toggle('gone', $('f-allday').checked);
            if (!$('f-allday').checked && !$('f-time').value) $('f-time').value = '18:00';
            $('f-remind').value = $('f-allday').checked ? '1440' : '60';
        });
        $('btn-signin').addEventListener('click', () => { try { window.clearChowaniecSession(); } catch (e) { /* ignore */ } location.reload(); });
        setInterval(() => { if (document.visibilityState === 'visible' && $('form-modal').classList.contains('gone')) load().then(render).catch(() => {}); }, 30000);
    }

    async function shift(n, fromSwipe) {
        let { y, m } = state.month;
        m += n;
        if (m < 0) { m = 11; y--; } else if (m > 11) { m = 0; y++; }
        state.month = { y, m };
        state.selected = null;
        render();                       // the new month's days straight away; its events follow
        slideIn(n, fromSwipe);
        await load().catch(() => {});
        render();
    }

    // ---- swipe the month left / right ----
    const reducedMo = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function slideIn(n, fromSwipe) {
        const g = $('grid'), t = $('month-title');
        if (reducedMo()) return;
        [g, t].forEach((el) => {
            el.style.transition = 'none';
            el.style.transform = `translateX(${n > 0 ? 42 : -42}%)`;
            el.style.opacity = '0';
            void el.offsetWidth;
            el.style.transition = 'transform .42s cubic-bezier(.22,1,.36,1), opacity .25s ease';
            el.style.transform = ''; el.style.opacity = '';
        });
    }
    function bindSwipe() {
        const g = $('grid'), t = $('month-title');
        const card = g.closest('section');
        if (card) card.style.overflow = 'hidden';
        g.style.touchAction = 'pan-y';
        let sw = null;
        g.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 1) { sw = null; return; }
            sw = { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, on: false, trail: [{ x: e.touches[0].clientX, t: performance.now() }] };
        }, { passive: true });
        g.addEventListener('touchmove', (e) => {
            if (!sw) return;
            const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
            if (!sw.on) {
                if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
                if (Math.abs(dy) > Math.abs(dx)) { sw = null; return; }   // scrolling the page
                sw.on = true;
                [g, t].forEach((el) => { el.style.transition = 'none'; });
            }
            if (e.cancelable) e.preventDefault();
            sw.dx = dx;
            sw.trail.push({ x: e.touches[0].clientX, t: performance.now() }); if (sw.trail.length > 5) sw.trail.shift();
            const w = g.offsetWidth || 1;
            g.style.transform = `translateX(${dx}px)`;
            g.style.opacity = String(1 - Math.min(0.6, Math.abs(dx) / w));
            t.style.transform = `translateX(${dx * 0.4}px)`;
            t.style.opacity = String(1 - Math.min(0.7, Math.abs(dx) / (w * 0.7)));
        }, { passive: false });
        const end = () => {
            const s = sw; sw = null;
            if (!s || !s.on) return;
            const a = s.trail[0], b = s.trail[s.trail.length - 1];
            const v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
            const go = Math.abs(s.dx) > Math.min(90, g.offsetWidth * 0.25) || (Math.abs(v) > 0.5 && Math.abs(s.dx) > 24);
            if (go) {
                const n = s.dx < 0 ? 1 : -1;
                const out = n > 0 ? -60 : 60;
                [g, t].forEach((el) => { el.style.transition = 'transform .16s ease-in, opacity .16s ease-in'; el.style.transform = `translateX(${el === g ? out : out * 0.4}%)`; el.style.opacity = '0'; });
                if (window.ChowaniecHaptics) window.ChowaniecHaptics.tap('light');
                setTimeout(() => shift(n, true), 150);
            } else {
                [g, t].forEach((el) => { el.style.transition = 'transform .45s cubic-bezier(.3,1.35,.45,1), opacity .25s ease'; el.style.transform = ''; el.style.opacity = ''; });
            }
            g.dataset.swiped = '1';
            setTimeout(() => { delete g.dataset.swiped; }, 300);
        };
        g.addEventListener('touchend', end);
        g.addEventListener('touchcancel', () => { if (sw) sw.dx = 0; end(); });
    }

    async function loadBirthdays() {
        for (let i = 0; i < 20 && !window.ChowaniecPolish; i++) await new Promise((r) => setTimeout(r, 100));
        if (!window.ChowaniecPolish) return;
        state.bdays = await window.ChowaniecPolish.birthdays();
        render();
    }

    async function start() {
        state.user = getUser();
        if (!state.user || !state.user.key) { $('signin-modal').classList.remove('gone'); return; }
        bind();
        $('cal-offline').addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) boot(); });
        window.addEventListener('online', () => boot());
        window.ChowaniecRefresh = () => boot().then(() => navigator.onLine !== false);   // pull to refresh (/gestures.js)
        await boot();
    }

    let booted = false, booting = false;
    async function boot() {
        if (booting) return;
        if (booted) { await load().then(render).catch(() => {}); return; }
        booting = true;
        try {
            try {
                const rooms = await api('/.netlify/functions/group?rooms=1');
                state.rooms = rooms.rooms || [];
            } catch (e) { state.rooms = [{ id: 'everyone', name: 'Everyone' }]; }
            const first = await api(API);
            state.today = first.today;
            const p = parse(state.today);
            state.month = { y: p.y, m: p.m };
            await load();
            booted = true;
        } catch (e) {
            // No connection (or the server is down): show what this device saw last instead of failing.
            const cache = readCache();
            if (cache && cache.events) {
                state.events = cache.events;
                state.linked = cache.linked || [];
                if (cache.rooms && cache.rooms.length) state.rooms = cache.rooms;
                state.today = cache.today || localToday();
            } else {
                state.events = [];
                state.today = state.today || localToday();
            }
            if (!state.month) { const p = parse(state.today); state.month = { y: p.y, m: p.m }; }
            render();
            if (!e.offline && !(cache && cache.events)) { $('list').innerHTML = `<p class="text-sm text-gray-400 py-6 text-center">${esc(e.message)}</p>`; }
            else showOffline(cache && cache.events ? cache : false);
            if (!(cache && cache.events) && e.offline) $('list').innerHTML = `<div class="ch-empty"><span class="ch-empty__icon">${IC.off}</span><span class="ch-empty__title">You’re offline</span><p>Your events will appear here when you’re connected again.</p></div>`;
            return;
        } finally { booting = false; }
        const params = new URLSearchParams(location.search);
        const deep = params.get('event');
        render();
        loadBirthdays().catch(() => {});
        // "Add to calendar?" from a chat message opens the form already filled in.
        if (params.get('add') === '1') {
            openForm(null, /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date') : null);
            if (params.get('title')) $('f-title').value = params.get('title').slice(0, 120);
            if (/^\d{2}:\d{2}$/.test(params.get('time') || '')) { $('f-allday').checked = false; $('time-row').classList.remove('gone'); $('f-time').value = params.get('time'); }
            if (params.get('room') && state.rooms.some((r) => r.id === params.get('room'))) $('f-room').value = params.get('room');
        }
        if (deep) {
            const found = state.events.find((e) => e.id === deep);
            if (found) { state.selected = found.date; render(); openForm(found); }
        }
        icons();
    }

    window.returnToHub = () => { location.href = ['localhost', '127.0.0.1'].includes(location.hostname) || location.protocol === 'file:' ? '../index.html' : '/'; };
    window.initializeProtectedContent = start;
    window.addEventListener('DOMContentLoaded', () => { icons(); if (window.isAppAuthorized && window.isAppAuthorized()) start(); });
})();
