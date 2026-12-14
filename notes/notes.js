// Chowaniec Notes front end. Talks to /.netlify/functions/notes and /.netlify/functions/notes-ai.
(function () {
    'use strict';

    const API = '/.netlify/functions/notes';
    const AI_API = '/.netlify/functions/notes-ai';
    const AUTOSAVE_MS = 1200;
    const AI_TIMEOUT_MS = 90000;

    const FILTERS = [
        { id: 'all', name: 'All', icon: 'notebook' },
        { id: 'mine', name: 'Mine', icon: 'pencil' },
        { id: 'shared', name: 'Shared', icon: 'users' },
        { id: 'meeting', name: 'Meeting Notes', icon: 'video' },
        { id: 'tasks', name: 'My tasks', icon: 'list-checks' }
    ];

    const AI_LABELS = {
        summarize: 'Summary',
        cleanup: 'Cleaned-up note',
        action_items: 'Action items',
        ask: 'AI answer',
        diagram: 'Diagram',
        memory: 'What the AI remembers'
    };

    const RAW_KEY = 'chowaniec_notes_raw';
    try { window.NotesFamilyZone = window.NotesFamilyZone || localStorage.getItem('chowaniec_family_zone') || undefined; } catch (e) { /* ignore */ }
    let live = null;              // the live (formatted) editor; null until started or if it failed to load
    const isRaw = () => { try { return localStorage.getItem(RAW_KEY) === '1'; } catch (e) { return false; } };

    const state = {
        user: null,
        notes: [],
        listLoaded: false,
        listError: '',
        filter: 'all',
        search: '',
        current: null,      // { id, title, markdown, shared, owner, source, meetingCode, createdAt, updatedAt, updatedBy, etag }
        dirty: false,
        saving: false,
        saveAgain: false,
        saveError: '',
        conflict: null,
        saveTimer: null,
        view: 'edit',
        pane: 'list',
        openSeq: 0,
        ai: null,           // { mode, status: 'loading'|'done'|'error', markdown, truncated, error, controller }
        liveLock: false,    // Live Notes (live.js) is writing this note
        peopleOpen: false   // the "specific people" picker is open
    };

    const $ = (id) => document.getElementById(id);

    // --- HELPERS ---
    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function icons() {
        if (window.lucide) window.lucide.createIcons();
    }

    function isDesktop() {
        return window.matchMedia('(min-width: 1024px)').matches;
    }

    function relativeTime(iso) {
        const t = Date.parse(iso);
        if (isNaN(t)) return '';
        const diff = Math.max(0, Date.now() - t) / 1000;
        if (diff < 45) return 'just now';
        if (diff < 3600) return Math.round(diff / 60) + 'm ago';
        if (diff < 86400) return Math.round(diff / 3600) + 'h ago';
        if (diff < 86400 * 7) return Math.round(diff / 86400) + 'd ago';
        const d = new Date(t);
        const opts = { month: 'short', day: 'numeric' };
        if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
        return d.toLocaleDateString('en-US', opts);
    }

    function fullTime(iso) {
        const t = Date.parse(iso);
        return isNaN(t) ? '' : new Date(t).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    }

    function previewOf(markdown) {
        return String(markdown || '').replace(/[#>*_`|[\]-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    }

    function renderMarkdown(md) {
        if (!window.marked || !window.DOMPurify) return '<p>' + escapeHtml(md) + '</p>';
        return DOMPurify.sanitize(marked.parse(String(md || ''), { gfm: true, breaks: true }));
    }

    function setMarkdownHtml(el, md) {
        el.innerHTML = renderMarkdown(md);
        el.querySelectorAll('table').forEach((table) => {
            if (table.parentElement && table.parentElement.classList.contains('table-wrap')) return;
            const wrap = document.createElement('div');
            wrap.className = 'table-wrap';
            table.parentNode.insertBefore(wrap, table);
            wrap.appendChild(table);
        });
        if (window.NotesDiagrams) window.NotesDiagrams.enhance(el);
        decorateReminders(el);
    }

    // "⏰ 2026-12-19 08:00" -> a chip "⏰ Sat, Dec 19 · 8:00 AM"; "@Nicole" -> a name chip.
    const WHEN_RE = /⏰\s*(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2})|(^|[^\p{L}\p{N}_@])@([\p{L}][\p{L}\p{N}_-]*)/gu;
    function whenLabel(date, time) {
        const zone = window.NotesFamilyZone || 'America/Chicago';
        const at = window.NotesDiagrams ? window.NotesDiagrams.zonedToUtc(`${date} ${time}`, zone) : NaN;
        if (!Number.isFinite(at)) return `${date} ${time}`;
        const d = new Date(at);
        const fmt = new Intl.DateTimeFormat(undefined, { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d).replace(/, (\d+:)/, ' · $1');
        return at < Date.now() ? fmt : fmt;
    }
    // [[Note title]] -> a link that opens that note.
    function decorateNoteLinks(el) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (t) => (t.nodeValue.includes('[[') && !t.parentElement.closest('pre, code, a') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach((t) => {
            const parts = t.nodeValue.split(/(\[\[[^\]\n]{1,120}\]\])/);
            if (parts.length < 2) return;
            const frag = document.createDocumentFragment();
            parts.forEach((p) => {
                const m = p.match(/^\[\[(.+)\]\]$/);
                if (!m) { if (p) frag.appendChild(document.createTextNode(p)); return; }
                const a = document.createElement('a');
                a.href = '#';
                a.className = 'note-link';
                a.dataset.title = m[1];
                a.textContent = m[1];
                frag.appendChild(a);
            });
            t.parentNode.replaceChild(frag, t);
        });
    }

    function decorateReminders(el) {
        decorateNoteLinks(el);
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
            acceptNode: (t) => (/⏰|@/.test(t.nodeValue) && !t.parentElement.closest('pre, code, a, .when-chip, .at-chip') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT)
        });
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach((t) => {
            const text = t.nodeValue;
            WHEN_RE.lastIndex = 0;
            let m, last = 0, changed = false;
            const frag = document.createDocumentFragment();
            while ((m = WHEN_RE.exec(text))) {
                const start = m.index + (m[3] ? m[3].length : 0);
                frag.appendChild(document.createTextNode(text.slice(last, start)));
                const chip = document.createElement('span');
                if (m[1]) {
                    chip.className = 'when-chip';
                    chip.textContent = '⏰ ' + whenLabel(m[1], m[2]);
                    chip.title = 'Reminder';
                } else {
                    chip.className = 'at-chip';
                    chip.textContent = '@' + m[4];
                }
                frag.appendChild(chip);
                last = m.index + m[0].length;
                changed = true;
            }
            if (!changed) return;
            frag.appendChild(document.createTextNode(text.slice(last)));
            t.parentNode.replaceChild(frag, t);
        });
    }

    function fileNameFor(title) {
        const base = String(title || '').toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 80);
        return (base || 'note') + '.md';
    }

    let toastTimer = null;
    function toast(message, kind) {
        const el = $('toast');
        const icon = kind === 'error' ? 'circle-alert' : kind === 'warn' ? 'triangle-alert' : kind === 'offline' ? 'cloud-off' : 'check';
        el.innerHTML = `<i data-lucide="${icon}" class="w-4 h-4 shrink-0 ${kind === 'error' ? 'text-red-300' : kind === 'warn' || kind === 'offline' ? 'text-amber-300' : 'text-emerald-300'}"></i><span>${escapeHtml(message)}</span>`;
        el.classList.remove('hidden');
        el.classList.add('flex');
        // Long messages (offline sync news) read better in a rounded box than in the pill.
        el.style.borderRadius = message.length > 70 ? '18px' : '';
        el.style.textAlign = message.length > 70 ? 'left' : '';
        icons();
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.classList.add('hidden');
            el.classList.remove('flex');
        }, kind === 'warn' ? 10000 : kind === 'error' ? 5000 : kind === 'offline' ? 4000 : 2400);
    }

    async function copyText(text) {
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
                return true;
            }
        } catch (e) { /* fall back below */ }
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        ta.remove();
        return ok;
    }

    function showModal(id) {
        const m = $(id);
        m.classList.remove('hidden');
        m.classList.add('flex');
    }

    function hideModal(id) {
        const m = $(id);
        m.classList.add('hidden');
        m.classList.remove('flex');
    }

    function isModalOpen(id) {
        return !$(id).classList.contains('hidden');
    }

    // --- AUTH & API ---
    function getUser() {
        return typeof window.getChowaniecUser === 'function' ? window.getChowaniecUser() : null;
    }

    function showSignInAgain() {
        showModal('signin-modal');
        icons();
    }

    function signInAgain() {
        try {
            window.clearChowaniecSession();
        } catch (e) { /* ignore */ }
        state.dirty = false;
        window.location.reload();
    }

    class ApiError extends Error {
        constructor(status, message, data) {
            super(message);
            this.status = status;
            this.data = data || {};
        }
    }

    async function api(url, options) {
        const opts = options || {};
        const user = getUser();
        if (!user || !user.key) {
            showSignInAgain();
            throw new ApiError(401, 'Please sign in again.');
        }
        const headers = { 'X-Chowaniec-Key': user.key };
        if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
        let res;
        try {
            res = await fetch(url, {
                method: opts.method || 'GET',
                headers,
                body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
                signal: opts.signal,
                cache: 'no-store'
            });
        } catch (e) {
            if (e && e.name === 'AbortError') throw e;
            throw new ApiError(0, 'Could not reach the server. Check your connection.');
        }
        let data = {};
        try { data = await res.json(); } catch (e) { data = {}; }
        if (res.status === 401) {
            showSignInAgain();
            throw new ApiError(401, data.error || 'Please sign in again.', data);
        }
        if (!res.ok) throw new ApiError(res.status, data.error || `Something went wrong (${res.status}).`, data);
        return data;
    }

    // --- PERMISSIONS ---
    function isOwner(note) {
        return !!note && !!state.user && note.owner === state.user.name;
    }
    // Everyone who can open a note can edit it, unless the owner or a host locked editing.
    function canEdit(note) {
        if (!note) return false;
        return !note.id || isOwner(note) || !!state.user.host || !note.lockEdit;
    }
    function canCheck(note) {
        if (!note) return false;
        return !note.id || isOwner(note) || !!state.user.host || !note.lockCheck;
    }
    function peopleList(note) {
        return Array.isArray(note && note.sharedWith) ? note.sharedWith : [];
    }
    function visibilityOf(note) {
        if (note.shared) return 'shared';
        return peopleList(note).length || state.peopleOpen ? 'people' : 'private';
    }
    function visibilityLabel(note) {
        const v = visibilityOf(note);
        if (v === 'shared') return 'Shared with everyone';
        if (v === 'people') {
            const who = peopleList(note);
            return who.length ? 'Shared with ' + who.join(', ') : 'Shared with specific people';
        }
        return 'Private';
    }
    function familyOthers(note) {
        const all = window.chowaniecPeople ? window.chowaniecPeople() : [];
        return all.filter((name) => name !== note.owner);
    }
    function canShare(note) {
        return !!note && (!note.id || isOwner(note) || !!state.user.host);
    }
    function canDelete(note) {
        return !!note && !!note.id && (isOwner(note) || !!state.user.host);
    }

    // --- LIST ---
    function filteredNotes() {
        const q = state.search.trim().toLowerCase();
        return state.notes.filter((n) => {
            if (state.filter === 'mine' && n.owner !== state.user.name) return false;
            if (state.filter === 'shared' && !n.shared && !peopleList(n).length) return false;
            if (state.filter === 'meeting' && n.source !== 'agent') return false;
            if (!q) return true;
            return String(n.title || '').toLowerCase().includes(q) || String(n.preview || '').toLowerCase().includes(q);
        });
    }

    function renderFilters() {
        $('filter-chips').innerHTML = FILTERS.map((f) => {
            const active = f.id === state.filter;
            return `
                <button type="button" data-filter="${f.id}" aria-pressed="${active}" class="filter-chip shrink-0 whitespace-nowrap min-h-[40px] px-4 py-2 rounded-full border text-xs font-medium transition-colors flex items-center gap-1.5 ${active ? 'bg-black text-white border-black' : 'bg-white text-gray-600 border-gray-200 hover:border-black'}">
                    <i data-lucide="${f.icon}" class="w-3.5 h-3.5"></i>${escapeHtml(f.name)}
                </button>`;
        }).join('');
    }

    // --- MY TASKS: every open checklist item that's mine, across all notes ---
    async function loadMyTasks() {
        try {
            const data = await api(`${API}?mytasks=1`);
            state.myTasks = data.items || [];
            state.myTasksError = '';
        } catch (e) {
            if (!state.myTasks) state.myTasksError = e.status === 0 ? 'You’re offline. My tasks needs a connection.' : e.message;
        }
        if (state.filter === 'tasks') renderList();
    }

    function renderMyTasks(container, countEl) {
        if (!state.myTasks) {
            countEl.textContent = state.myTasksError ? 'Could not load' : 'Loading…';
            container.innerHTML = state.myTasksError ? `<p class="text-sm text-red-600 p-4">${escapeHtml(state.myTasksError)}</p>` : '<div class="sk" style="height:60px"></div><div class="sk" style="height:60px"></div>';
            return;
        }
        const q = state.search.trim().toLowerCase();
        const items = state.myTasks.filter((t) => !q || (t.text + ' ' + t.noteTitle).toLowerCase().includes(q));
        countEl.textContent = `${items.length} ${items.length === 1 ? 'task' : 'tasks'} for you`;
        if (!items.length) {
            container.innerHTML = `<div class="bg-white p-8 rounded-3xl border border-gray-100 text-center space-y-3">
                <i data-lucide="party-popper" class="w-8 h-8 text-gray-300 mx-auto"></i>
                <h3 class="text-lg font-medium text-black">Nothing on your plate</h3>
                <p class="text-xs text-gray-400 font-light">Tasks show up here when a checklist item mentions you, like “@${escapeHtml(state.user.name)}” or “${escapeHtml(state.user.name)}: …”.</p></div>`;
            icons();
            return;
        }
        const now = Date.now();
        const due = (t) => {
            if (!t.due) return '';
            const late = t.due < now;
            const label = new Date(t.due).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
            return `<span class="text-[11px] font-medium ${late ? 'text-red-600' : 'text-orange-600'}">${late ? 'Overdue · ' : ''}${escapeHtml(label)}</span>`;
        };
        const clean = (text) => escapeHtml(text.replace(/⏰\s*\S+\s+\S+/, '').replace(/\*\*/g, '').trim());
        container.innerHTML = items.map((t) => `
            <div class="task-row bg-white px-4 py-3 rounded-2xl border border-gray-100 flex items-start gap-3">
                <button type="button" data-tick="${escapeHtml(t.noteId)}" data-index="${t.index}" data-text="${escapeHtml(t.text)}" aria-label="Done: ${clean(t.text)}" class="shrink-0 mt-0.5 w-6 h-6 rounded-md border-2 border-gray-300 hover:border-black flex items-center justify-center"></button>
                <div class="min-w-0 flex-1">
                    <p class="text-sm text-gray-800">${clean(t.text)}</p>
                    <button type="button" data-open-note="${escapeHtml(t.noteId)}" class="text-[11px] text-gray-400 hover:text-black mr-2">${escapeHtml(t.noteTitle)}</button>${due(t)}
                </div>
            </div>`).join('');
        icons();
    }

    async function tickMyTask(btn) {
        btn.disabled = true;
        btn.classList.add('bg-black', 'border-black');
        btn.innerHTML = '<i data-lucide="check" class="w-4 h-4 text-white"></i>';
        icons();
        try {
            await api(API, { method: 'PUT', body: { id: btn.dataset.tick, action: 'toggle', index: Number(btn.dataset.index), checked: true, text: btn.dataset.text } });
            state.myTasks = state.myTasks.filter((t) => !(t.noteId === btn.dataset.tick && t.index === Number(btn.dataset.index)));
            setTimeout(() => { renderList(); loadMyTasks(); }, 450);
        } catch (e) {
            toast(e.message, 'error');
            loadMyTasks();
        }
    }

    // --- ASK YOUR NOTES: a question typed in Search is answered by the AI from all your notes ---
    const looksLikeQuestion = (q) => /\?\s*$/.test(q.trim()) || (/^(what|when|where|who|why|how|which|did|do|does|is|are|was|were|can|should|find|show|list)\b/i.test(q.trim()) && q.trim().split(/\s+/).length >= 3);
    function askNotes(question) {
        if (state.ai && state.ai.controller) state.ai.controller.abort();
        const controller = new AbortController();
        const ai = { mode: 'ask', status: 'loading', markdown: '', error: '', controller, global: true, question };
        state.ai = ai;
        renderAi();
        showModal('ai-modal');
        api(AI_API, {
            method: 'POST', signal: controller.signal, timeout: AI_TIMEOUT_MS,
            body: { mode: 'ask', markdown: '', title: 'All notes', editable: false,
                instruction: `Answer this question from the family's notes: ${question}\nSearch the notes (try a few different words), read the ones that matter, and answer in a few short lines. Link every note you used. If the notes don't say, say so.` }
        }).then((data) => {
            if (state.ai !== ai) return;
            ai.status = 'done';
            ai.markdown = data.markdown || '';
            ai.read = Number(data.read) || 0;
        }).catch((e) => {
            if (state.ai !== ai || e.name === 'AbortError') return;
            ai.status = 'error';
            ai.error = e.message || 'The AI could not answer.';
        }).finally(() => { if (state.ai === ai) renderAi(); });
    }

    // --- MEETING FEEDBACK: pick a meeting; the AI proposes edits to this note from what was said about it ---
    function openFeedbackPicker() {
        closeMenus();
        const meetings = state.notes.filter((n) => n.source === 'agent' || n.meetingCode).slice(0, 12);
        $('pick-list').innerHTML = meetings.length ? meetings.map((n) => `
            <button type="button" data-pick="${escapeHtml(n.id)}" data-title="${escapeHtml(n.title)}" class="w-full text-left px-4 py-3 rounded-2xl border border-gray-100 hover:border-black">
                <span class="block text-sm font-medium text-black">${escapeHtml(n.title)}</span>
                <span class="block text-[11px] text-gray-400">${escapeHtml(new Date(n.updatedAt).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }))}</span>
            </button>`).join('') : '<p class="text-sm text-gray-500">No meeting notes yet. They appear when the Meeting Agent runs in Meet.</p>';
        showModal('pick-modal');
    }

    function renderList() {
        renderFilters();
        const container = $('notes-list');
        const countEl = $('list-count');
        if (state.filter === 'tasks') return renderMyTasks(container, countEl);

        if (!state.listLoaded) {
            countEl.textContent = state.listError ? 'Could not load' : 'Loading…';
            container.innerHTML = state.listError ? `
                <div class="bg-white p-6 rounded-3xl border border-red-100 text-center space-y-3">
                    <i data-lucide="circle-alert" class="w-6 h-6 text-red-400 mx-auto"></i>
                    <p class="text-sm text-red-600">${escapeHtml(state.listError)}</p>
                    <button type="button" data-action="reload-list" class="min-h-[40px] px-5 rounded-full border border-gray-200 text-xs font-medium hover:border-black">Try again</button>
                </div>` : [1, 2, 3].map(() => `
                <div class="bg-white p-5 rounded-3xl border border-gray-100 space-y-3 animate-pulse">
                    <div class="h-4 bg-gray-100 rounded-full w-2/3"></div>
                    <div class="h-3 bg-gray-50 rounded-full w-full"></div>
                    <div class="h-3 bg-gray-50 rounded-full w-1/2"></div>
                </div>`).join('');
            icons();
            return;
        }

        const list = filteredNotes();
        countEl.textContent = `${list.length} ${list.length === 1 ? 'note' : 'notes'}`;
        const askRow = looksLikeQuestion(state.search) ? `<button type="button" data-ask-notes class="w-full text-left bg-violet-50 border border-violet-100 hover:border-violet-300 px-4 py-3 rounded-2xl flex items-center gap-3">
                <i data-lucide="sparkles" class="w-4 h-4 text-violet-600 shrink-0"></i><span class="text-sm text-violet-900">Ask the AI: <b>${escapeHtml(state.search.trim())}</b></span></button>` : '';

        if (state.notes.length === 0) {
            container.innerHTML = `
                <div class="bg-white p-8 rounded-3xl border border-gray-100 text-center space-y-4">
                    <i data-lucide="notebook-pen" class="w-8 h-8 text-gray-300 mx-auto"></i>
                    <h3 class="text-lg font-medium text-black">No notes yet</h3>
                    <p class="text-xs text-gray-400 font-light">Write down rehearsal plans, meeting minutes or anything the family should remember.</p>
                    <button type="button" data-action="new-note" class="mt-1 min-h-[40px] px-6 py-2.5 rounded-full bg-black text-white text-xs font-medium hover:bg-gray-800 transition-colors">Write your first note</button>
                </div>`;
            icons();
            return;
        }

        if (list.length === 0) {
            container.innerHTML = askRow + `
                <div class="bg-white p-8 rounded-3xl border border-dashed border-gray-200 text-center space-y-3">
                    <i data-lucide="search-x" class="w-7 h-7 text-gray-300 mx-auto"></i>
                    <h3 class="text-base font-medium text-black">Nothing matches</h3>
                    <p class="text-xs text-gray-400 font-light">Try another word or a different filter.</p>
                    <button type="button" data-action="clear-search" class="min-h-[40px] px-5 rounded-full border border-gray-200 text-xs font-medium hover:border-black">Clear search &amp; filters</button>
                </div>`;
            icons();
            return;
        }

        const activeId = state.current && state.current.id;
        container.innerHTML = askRow + list.map((n) => {
            const active = n.id === activeId;
            const mine = n.owner === state.user.name;
            return `
                <button type="button" data-id="${escapeHtml(n.id)}" class="note-item w-full text-left bg-white p-5 rounded-3xl border transition-all block ${active ? 'border-black shadow-md' : 'border-gray-100 hover:border-gray-300 hover:shadow-lg hover:shadow-gray-200/50'}" ${active ? 'aria-current="true"' : ''}>
                    <div class="flex items-start justify-between gap-3">
                        <h3 class="note-item-title font-serif text-lg text-black leading-snug break-words min-w-0">${escapeHtml(n.title || 'Untitled note')}</h3>
                        <span class="shrink-0 mt-1 text-gray-400" title="${escapeHtml(n.shared ? 'Shared with everyone' : peopleList(n).length ? 'Shared with ' + peopleList(n).join(', ') : 'Private')}">
                            <i data-lucide="${n.shared ? 'users' : peopleList(n).length ? 'user-check' : 'lock'}" class="w-3.5 h-3.5"></i>
                        </span>
                    </div>
                    ${n.preview ? `<p class="clamp-2 text-sm text-gray-500 font-light mt-1 break-words">${escapeHtml(n.preview)}</p>` : '<p class="text-sm text-gray-300 font-light mt-1 italic">Empty note</p>'}
                    <div class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-mono uppercase tracking-widest text-gray-400">
                        <span>${mine ? 'You' : escapeHtml(n.owner)}</span>
                        <span>&bull;</span>
                        <span title="${escapeHtml(fullTime(n.updatedAt))}">${escapeHtml(relativeTime(n.updatedAt))}</span>
                        ${n.tasks && n.tasks.total ? `<span class="inline-flex items-center gap-1 normal-case tracking-normal font-sans text-[11px] font-medium ${n.tasks.done === n.tasks.total ? 'text-emerald-700 bg-emerald-50 border-emerald-100' : 'text-gray-600 bg-gray-50 border-gray-100'} border rounded-full px-2 py-0.5" title="Checklist progress"><i data-lucide="list-checks" class="w-3 h-3"></i>${n.tasks.done}/${n.tasks.total}</span>` : ''}
                        ${n.source === 'agent' ? '<span class="ml-auto inline-flex items-center gap-1 normal-case tracking-normal font-sans text-[11px] font-medium text-violet-700 bg-violet-50 border border-violet-100 rounded-full px-2 py-0.5"><i data-lucide="video" class="w-3 h-3"></i>Meeting</span>' : ''}
                    </div>
                </button>`;
        }).join('');
        icons();
    }

    async function loadList() {
        try {
            const data = await api(API);
            state.notes = Array.isArray(data.notes) ? data.notes : [];
            state.listLoaded = true;
            state.listError = '';
            state.offline = false;
            Offline.saveList(state.notes);
            Offline.overlayList();
            if (data.zone) { window.NotesFamilyZone = data.zone; try { localStorage.setItem('chowaniec_family_zone', data.zone); } catch (x) { /* ignore */ } }
            if (Array.isArray(data.pinned)) { Offline.setPinned(data.pinned); prefetchPinned(data.pinned); }
        } catch (e) {
            const cached = e.status === 0 ? Offline.readList() : null;
            if (cached) {
                // No connection: show the saved list (with any edits made offline).
                if (!state.listLoaded || state.offline) state.notes = cached.notes;
                state.listLoaded = true;
                state.listError = '';
                if (!state.offline) toast('You’re offline. Showing notes saved on this device.', 'offline');
                state.offline = true;
                Offline.overlayList();
            } else if (!state.listLoaded) state.listError = e.message;
            else if (e.status !== 401 && e.status !== 0) toast(e.message, 'error');
        }
        renderList();
    }

    // Trip notes (anything with a countdown or ⏰ reminders) are downloaded ahead of time, so they open offline.
    async function prefetchPinned(ids) {
        for (const id of ids.slice(0, 15)) {
            const s = state.notes.find((n) => n.id === id);
            const cached = Offline.readNote(id);
            if (!s || (cached && cached.note.updatedAt === s.updatedAt) || Offline.queuedFor({ id })) continue;
            try {
                const data = await api(`${API}?id=${encodeURIComponent(id)}`);
                if (data && data.note) Offline.saveNote(data.note, data.etag);
            } catch (e) { if (e.status === 0) return; }
        }
    }

    function upsertSummary(note) {
        const summary = Object.assign({}, note, { preview: previewOf(note.markdown) });
        delete summary.markdown;
        delete summary.etag;
        state.notes = state.notes.filter((n) => n.id !== note.id);
        state.notes.unshift(summary);
        state.notes.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    }

    // --- OFFLINE ---
    // Notes are kept on this device so they can be read without a connection:
    //   the list (chowaniec_notes_list_<user>) and each note you open (chowaniec_note_<user>_<id>, at most
    //   NOTE_CACHE_MAX notes, least recently opened dropped first, very large notes skipped).
    // Edits made offline wait in chowaniec_notes_outbox_<user> with the version (etag) they started from and are
    // sent when the connection is back. If someone else changed the note in the meantime (409), both versions
    // are kept: theirs stays in the note and yours is saved as a new note "… (your offline copy)".
    const NOTE_CACHE_MAX = 40;
    const NOTE_CACHE_BYTES = 200 * 1024;
    const Offline = (() => {
        const who = () => String((state.user && state.user.name) || '').toLowerCase();
        const listKey = () => `chowaniec_notes_list_${who()}`;
        const indexKey = () => `chowaniec_notes_index_${who()}`;
        const noteKey = (id) => `chowaniec_note_${who()}_${id}`;
        const outboxKey = () => `chowaniec_notes_outbox_${who()}`;
        const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
        const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
        const drop = (k) => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } };

        const pinKey = () => `chowaniec_notes_pinned_${who()}`;
        function setPinned(ids) { write(pinKey(), Array.isArray(ids) ? ids : []); }
        function pinned() { const v = read(pinKey(), []); return Array.isArray(v) ? v : []; }
        function saveList(notes) { write(listKey(), { at: Date.now(), notes }); }
        function readList() { const v = read(listKey(), null); return v && Array.isArray(v.notes) ? v : null; }

        function saveNote(note, etag) {
            if (!note || !note.id) return;
            const json = JSON.stringify({ at: Date.now(), note, etag: etag || null });
            if (json.length > NOTE_CACHE_BYTES) return;
            const index = read(indexKey(), {});
            index[note.id] = Date.now();
            const ids = Object.keys(index).sort((a, b) => index[b] - index[a]);
            // Never evict a note with an offline edit waiting.
            const waiting = outbox();
            const keep = new Set(pinned());       // trip notes (countdowns, reminders) are always kept for offline
            ids.slice(NOTE_CACHE_MAX).forEach((id) => { if (!waiting[id] && !keep.has(id)) { drop(noteKey(id)); delete index[id]; } });
            try { localStorage.setItem(noteKey(note.id), json); } catch (e) {
                const oldest = Object.keys(index).filter((id) => id !== note.id && !waiting[id]).sort((a, b) => index[a] - index[b]).slice(0, 5);
                oldest.forEach((id) => { drop(noteKey(id)); delete index[id]; });
                try { localStorage.setItem(noteKey(note.id), json); } catch (x) { delete index[note.id]; }
            }
            write(indexKey(), index);
        }
        function readNote(id) { const v = read(noteKey(id), null); return v && v.note ? v : null; }
        function forgetNote(id) { drop(noteKey(id)); const index = read(indexKey(), {}); delete index[id]; write(indexKey(), index); }

        function outbox() { const v = read(outboxKey(), {}); return v && typeof v === 'object' ? v : {}; }
        function setOutbox(box) { if (Object.keys(box).length) write(outboxKey(), box); else drop(outboxKey()); }
        const queuedFor = (n) => (n ? outbox()[n.id || n.localId] || null : null);

        // Keeps the latest offline version of `n` (the open note) to send later.
        function queue(n) {
            if (!n.id && !n.localId) n.localId = `local-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
            const key = n.id || n.localId;
            const box = outbox();
            const before = box[key];
            box[key] = {
                id: n.id || null, localId: n.localId || null,
                title: n.title, markdown: n.markdown,
                baseEtag: before ? before.baseEtag : (n.etag || null),
                shared: !!n.shared, sharedWith: peopleList(n).slice(), lockEdit: !!n.lockEdit, lockCheck: !!n.lockCheck,
                at: Date.now()
            };
            setOutbox(box);
            const now = new Date().toISOString();
            const copy = { id: key, title: n.title, markdown: n.markdown, shared: !!n.shared, sharedWith: peopleList(n).slice(), lockEdit: !!n.lockEdit, lockCheck: !!n.lockCheck,
                owner: n.owner || state.user.name, source: n.source || 'manual', createdAt: n.createdAt || now, updatedAt: now, updatedBy: state.user.name, offline: true };
            saveNote(copy, box[key].baseEtag);
            upsertSummary(copy);
            const list = readList();
            if (list) saveList([Object.assign({}, copy, { preview: previewOf(copy.markdown), markdown: undefined })].concat(list.notes.filter((x) => x.id !== key)));
        }

        // Shows offline edits in the list (titles, previews, notes made offline).
        function overlayList() {
            const box = outbox();
            Object.keys(box).forEach((key) => {
                const q = box[key];
                const existing = state.notes.find((x) => x.id === key);
                const summary = Object.assign({}, existing || { id: key, owner: state.user.name, source: 'manual', shared: q.shared, createdAt: new Date(q.at).toISOString() },
                    { title: q.title, preview: previewOf(q.markdown), updatedAt: new Date(q.at).toISOString(), updatedBy: state.user.name, offline: true });
                state.notes = state.notes.filter((x) => x.id !== key);
                state.notes.unshift(summary);
            });
            state.notes.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
        }

        let flushing = false;
        async function flush() {
            if (flushing || navigator.onLine === false) return;
            const box = outbox();
            const keys = Object.keys(box).sort((a, b) => box[a].at - box[b].at);
            if (!keys.length) return;
            flushing = true;
            let synced = 0;
            let conflicts = 0;
            try {
                for (const key of keys) {
                    const q = outbox()[key];
                    if (!q) continue;
                    const n = state.current;
                    const isOpen = !!n && (n.id || n.localId) === key;
                    if (isOpen && (state.saving || state.dirty)) continue;   // the editor will save it itself
                    try {
                        let data;
                        if (!q.id) {
                            data = await api(API, { method: 'POST', body: { title: q.title, markdown: q.markdown, shared: q.shared, sharedWith: q.sharedWith, lockEdit: q.lockEdit, lockCheck: q.lockCheck } });
                            state.notes = state.notes.filter((x) => x.id !== key);
                            forgetNote(key);
                        } else {
                            const body = { id: q.id, title: q.title, markdown: q.markdown };
                            if (q.baseEtag) body.etag = q.baseEtag;
                            data = await api(API, { method: 'PUT', body });
                        }
                        const left = outbox();
                        // A newer offline edit may have been queued while this was sending: keep it, based on the new version.
                        const newer = left[key] && left[key].at !== q.at ? left[key] : null;
                        delete left[key];
                        if (newer) left[data.note.id] = Object.assign({}, newer, { id: data.note.id, localId: null, baseEtag: data.etag });
                        setOutbox(left);
                        saveNote(data.note, data.etag);
                        upsertSummary(data.note);
                        if (isOpen && state.current === n) {
                            n.id = data.note.id;
                            n.localId = null;
                            n.etag = data.etag;
                            n.updatedAt = data.note.updatedAt;
                            n.updatedBy = data.note.updatedBy;
                            setUrlId(n.id);
                        }
                        synced++;
                    } catch (e) {
                        if (e.status === 0 || e.status === 401) break;
                        if (e.status === 409 || e.status === 404 || e.status === 403) {
                            await keepBoth(key, q, e);
                            conflicts++;
                        } else if (e.status === 400 || e.status === 413) {
                            const left = outbox(); delete left[key]; setOutbox(left);
                            toast(`Couldn’t sync “${q.title || 'Untitled'}”: ${e.message}`, 'error');
                        } else break;
                    }
                }
            } finally {
                flushing = false;
                renderList();
                renderStatus();
            }
            // A "both versions kept" message matters more than "synced", so it is not covered up.
            if (synced && !conflicts) toast(synced === 1 ? 'Your offline edit is synced' : `${synced} offline edits are synced`);
        }

        // Conflict: the note changed (or went away) while this device was offline. Nothing is thrown away.
        async function keepBoth(key, q, err) {
            const title = `${q.title || 'Untitled'} (your offline copy)`;
            try {
                const made = await api(API, { method: 'POST', body: { title, markdown: q.markdown, shared: false } });
                const left = outbox(); delete left[key]; setOutbox(left);
                saveNote(made.note, made.etag);
                upsertSummary(made.note);
                const n = state.current;
                if (n && (n.id || n.localId) === key) {
                    if (err.status === 409 && err.data && err.data.note) {
                        openNoteObject(err.data.note, err.data.etag);
                        saveNote(err.data.note, err.data.etag);
                    } else {
                        openNoteObject(made.note, made.etag);
                        setUrlId(made.note.id);
                    }
                }
                toast(err.status === 409
                    ? `Someone else changed “${q.title || 'Untitled'}” while you were offline. Both versions are kept: yours is saved as “${title}”.`
                    : `“${q.title || 'Untitled'}” was deleted or unshared while you were offline. Your version is saved as “${title}”.`, 'warn');
            } catch (e) {
                if (e.status !== 0) toast(`Couldn’t sync “${q.title || 'Untitled'}”: ${e.message}`, 'error');
            }
        }

        return { saveList, readList, saveNote, readNote, queue, queuedFor, overlayList, flush, outbox, setPinned, pinned };
    })();

    // --- PANES / LAYOUT ---
    function setPane(pane) {
        state.pane = pane;
        $('list-pane').classList.toggle('hidden', pane !== 'list');
        $('editor-pane').classList.toggle('hidden', pane !== 'editor');
        if (!isDesktop()) window.scrollTo(0, 0);
    }

    function showEditorState(which) {
        $('editor-empty').classList.toggle('hidden', which !== 'empty');
        $('editor-empty').classList.toggle('flex', which === 'empty');
        $('editor-loading').classList.toggle('hidden', which !== 'loading');
        $('editor-loading').classList.toggle('flex', which === 'loading');
        $('editor').classList.toggle('hidden', which !== 'editor');
    }

    function setUrlId(id) {
        const url = new URL(window.location.href);
        if (id) url.searchParams.set('id', id);
        else url.searchParams.delete('id');
        history.replaceState(null, '', url.pathname + url.search + url.hash);
    }

    // --- LIVE EDITOR ---
    function setupLive() {
        if (!window.NotesLiveEditor || live) { applyRaw(); return; }
        try {
            live = window.NotesLiveEditor.create({
                textarea: $('note-body'),
                host: $('live-host'),
                renderBlock: (el, md) => { el.classList.add('md-preview'); setMarkdownHtml(el, md); },
                canToggle: () => false,
                onShortcut: (kind) => { if (kind) applyFormat(kind); },
                onBlockAction: (what, blk) => {
                    if (what === 'ai') return openAsk('ask', blk);
                    if (what === 'remind') return openRemind(blk);
                    if (what === 'aifill') return runAi('ask', `Fill in the empty cells${blk.column ? ` in the “${blk.column}” column` : ''} of the table I am pointing at, using this note and the family's other notes (search them). Replace the whole table with propose_edits (action "replace", find "@target"). Keep every filled cell as it is; leave a cell empty if the notes don't say.`, { text: blk.text });
                    if (what === 'raw') {
                        try { localStorage.setItem(RAW_KEY, '1'); } catch (e) { /* storage blocked */ }
                        applyRaw();
                        const ta = $('note-body');
                        ta.focus();
                        ta.setSelectionRange(blk.start, blk.end);
                        const lineNo = ta.value.slice(0, blk.start).split('\n').length;
                        ta.scrollTop = Math.max(0, (lineNo - 3) * 20);
                    }
                    return undefined;
                }
            });
        } catch (e) {
            console.error('Live editor failed', e);
            live = null;
        }
        applyRaw();
    }

    function applyRaw() {
        const raw = isRaw() || !live;
        $('btn-raw').setAttribute('aria-checked', String(raw));
        $('btn-raw').classList.toggle('hidden', !live);
        $('note-body').classList.toggle('hidden', !raw);
        $('live-host').classList.toggle('hidden', raw);
        $('write-label').textContent = raw ? 'Markdown' : 'Note';
        $('write-label').classList.toggle('font-mono', raw);
        if (live && !raw) live.refresh();
    }

    // The focusable editor: the live one, or the plain textarea in raw mode.
    function writer() {
        return live && !isRaw() ? live.el : $('note-body');
    }

    // --- EDITOR ---
    function applyView() {
        let view = state.view;
        if (view === 'split' && !isDesktop()) view = 'edit';
        document.querySelectorAll('.view-tab').forEach((tab) => {
            const active = tab.dataset.view === view;
            tab.setAttribute('aria-selected', String(active));
            tab.classList.toggle('bg-white', active);
            tab.classList.toggle('text-black', active);
            tab.classList.toggle('shadow-sm', active);
            tab.classList.toggle('text-gray-500', !active);
        });
        const body = $('editor-body');
        body.classList.toggle('lg:grid-cols-2', view === 'split');
        $('pane-write').classList.toggle('hidden', view === 'preview');
        $('pane-preview').classList.toggle('hidden', view === 'edit');
        const box = $('preview-box');
        box.classList.toggle('lg:h-[60vh]', view === 'split');
        box.classList.toggle('overflow-y-auto', view === 'split');
        $('md-toolbar').classList.toggle('hidden', view === 'preview');
        document.querySelectorAll('.fmt-btn').forEach((b) => {
            b.disabled = view === 'preview' || !canEdit(state.current);
        });
        if (view !== 'edit') renderPreview();
    }

    function renderPreview() {
        if (!state.current) return;
        const md = $('note-body').value;
        const box = $('preview-box');
        if (!md.trim()) {
            box.innerHTML = '<p class="text-gray-300 italic font-light">Nothing to preview yet.</p>';
            return;
        }
        setMarkdownHtml(box, md);
        enhanceChecklist(box);
    }

    let previewFrame = null;
    function schedulePreview() {
        if (state.view === 'edit' && !(state.view === 'split' && isDesktop())) return;
        if (previewFrame) return;
        previewFrame = requestAnimationFrame(() => {
            previewFrame = null;
            renderPreview();
        });
    }

    function renderMeta() {
        const n = state.current;
        const meta = $('note-meta');
        if (!n) { meta.innerHTML = ''; return; }
        const parts = [];
        parts.push(`<span class="inline-flex items-center gap-1 font-mono uppercase tracking-widest text-[10px]">By ${isOwner(n) ? 'you' : escapeHtml(n.owner)}</span>`);
        if (n.id && n.updatedAt) {
            const by = n.updatedBy && n.updatedBy !== n.owner ? ` by ${escapeHtml(n.updatedBy === state.user.name ? 'you' : n.updatedBy)}` : '';
            parts.push(`<span class="font-mono uppercase tracking-widest text-[10px]" title="${escapeHtml(fullTime(n.updatedAt))}">Updated ${escapeHtml(relativeTime(n.updatedAt))}${by}</span>`);
        } else {
            parts.push('<span class="font-mono uppercase tracking-widest text-[10px]">New note</span>');
        }
        if (n.source === 'agent') {
            parts.push(`<span class="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 bg-violet-50 border border-violet-100 rounded-full px-2 py-0.5"><i data-lucide="video" class="w-3 h-3"></i>Meeting${n.meetingCode ? ' &middot; ' + escapeHtml(n.meetingCode) : ''}</span>`);
        }
        meta.innerHTML = parts.join('<span class="text-gray-200">/</span>');
    }

    function renderShareControl() {
        const n = state.current;
        const el = $('share-control');
        if (!n) { el.innerHTML = ''; return; }
        const mode = visibilityOf(n);
        if (canShare(n)) {
            const opt = (value, label, icon) => {
                const active = mode === value;
                return `<button type="button" data-share="${value}" aria-pressed="${active}" class="share-opt min-h-[40px] px-3.5 sm:px-4 rounded-full text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${active ? 'bg-black text-white shadow-md' : 'text-gray-500 hover:text-black'}"><i data-lucide="${icon}" class="w-3.5 h-3.5"></i>${label}</button>`;
            };
            let html = `<div class="inline-flex bg-gray-50 border border-gray-100 rounded-full p-1" role="group" aria-label="Who can see this note">${opt('private', 'Only me', 'lock')}${opt('people', 'Specific people', 'user-check')}${opt('shared', 'Everyone', 'users')}</div>`;
            if (mode === 'people') {
                const chosen = peopleList(n);
                html += `<div class="mt-3 flex flex-wrap gap-2" role="group" aria-label="People who can see this note">` + familyOthers(n).map((name) => {
                    const on = chosen.includes(name);
                    return `<button type="button" data-person="${escapeHtml(name)}" aria-pressed="${on}" class="person-chip min-h-[40px] px-4 rounded-full border text-xs font-medium flex items-center gap-1.5 transition-colors ${on ? 'bg-black text-white border-black' : 'bg-white text-gray-600 border-gray-200 hover:border-black'}"><i data-lucide="${on ? 'check' : 'plus'}" class="w-3.5 h-3.5"></i>${escapeHtml(name)}</button>`;
                }).join('') + `</div>`;
                if (!chosen.length) html += `<p class="mt-2 text-xs text-gray-400 font-light">Tap the people who should see this note.</p>`;
            }
            if (mode !== 'private') {
                const sw = (kind, label, hint, on) => `<label class="flex items-center justify-between gap-4 min-h-[44px] py-1 cursor-pointer"><span><span class="block text-sm text-gray-800">${label}</span><span class="block text-xs text-gray-400 font-light">${hint}</span></span><input type="checkbox" role="switch" data-lock="${kind}" ${on ? 'checked' : ''} class="lock-switch shrink-0 w-5 h-5 accent-black"></label>`;
                html += `<div class="mt-3 border-t border-gray-100 pt-2">${sw('edit', 'Lock editing', 'Only you or a host can change the text.', !!n.lockEdit)}${sw('check', 'Lock checking off', 'Only you or a host can tick checklist items.', !!n.lockCheck)}</div>`;
            }
            el.innerHTML = html;
        } else {
            const locks = [n.lockEdit ? 'editing is locked' : '', n.lockCheck ? 'checking off is locked' : ''].filter(Boolean).join(' · ');
            el.innerHTML = `
                <div id="share-readonly" class="inline-flex flex-wrap items-center gap-x-2 gap-y-1 min-h-[40px] px-4 py-2 rounded-2xl bg-gray-50 border border-gray-100 text-xs text-gray-600">
                    <i data-lucide="${mode === 'shared' ? 'users' : mode === 'people' ? 'user-check' : 'lock'}" class="w-3.5 h-3.5"></i>
                    <span class="font-medium">${escapeHtml(visibilityLabel(n))}</span>
                    ${locks ? `<span class="text-gray-400 font-light">&middot; ${escapeHtml(locks)}</span>` : ''}
                    <span class="text-gray-400 font-light hidden sm:inline">&middot; only ${escapeHtml(n.owner)} or a host can change this</span>
                </div>`;
        }
        icons();
    }

    function renderStatus() {
        const el = $('save-status');
        const n = state.current;
        if (!n) { el.innerHTML = ''; return; }
        let html;
        if (state.conflict) {
            html = '<i data-lucide="triangle-alert" class="w-3.5 h-3.5 shrink-0 text-amber-500"></i><span class="truncate text-amber-600">Conflict &mdash; choose a version</span>';
        } else if (state.saving) {
            html = '<i data-lucide="loader-circle" class="w-3.5 h-3.5 shrink-0 spin"></i><span class="truncate">Saving&hellip;</span>';
        } else if (!state.dirty && Offline.queuedFor(n)) {
            html = '<i data-lucide="cloud-off" class="w-3.5 h-3.5 shrink-0 text-amber-500"></i><span class="truncate">Saved on this device &middot; syncs when you&rsquo;re online</span>';
        } else if (state.saveError) {
            html = `<i data-lucide="circle-alert" class="w-3.5 h-3.5 shrink-0 text-red-500"></i><span class="truncate text-red-600">Not saved: ${escapeHtml(state.saveError)} &middot; tap to retry</span>`;
        } else if (state.dirty) {
            html = '<span class="w-2 h-2 rounded-full bg-amber-400 shrink-0"></span><span class="truncate">Unsaved changes</span>';
        } else if (!n.id) {
            html = '<span class="w-2 h-2 rounded-full bg-gray-300 shrink-0"></span><span class="truncate">Draft &middot; saves as you type</span>';
        } else {
            html = '<i data-lucide="cloud-check" class="w-3.5 h-3.5 shrink-0 text-emerald-500"></i><span class="truncate">Saved</span>';
        }
        el.innerHTML = html;
        el.dataset.state = state.conflict ? 'conflict' : state.saving ? 'saving' : state.saveError ? 'error' : state.dirty ? 'dirty' : Offline.queuedFor(n) ? 'queued' : n.id ? 'saved' : 'draft';
        icons();
    }

    function renderEditor() {
        const n = state.current;
        if (!n) {
            showEditorState('empty');
            return;
        }
        showEditorState('editor');
        const editable = canEdit(n);
        const title = $('note-title');
        const body = $('note-body');
        if (title.value !== n.title) title.value = n.title;
        if (body.value !== n.markdown) body.value = n.markdown;
        title.readOnly = !editable;
        body.readOnly = !editable || state.liveLock;
        if (live) live.setReadOnly(body.readOnly);
        $('readonly-banner').classList.toggle('hidden', editable);
        $('readonly-banner').classList.toggle('flex', !editable);
        $('readonly-text').textContent = !n.lockCheck
            ? `Editing is locked on this note. You can still tick checklist items in the Preview tab. Only ${n.owner} or a host can change this.`
            : `Editing and checking off are locked on this note. Only ${n.owner} or a host can change this.`;

        const del = $('btn-delete');
        del.classList.toggle('hidden', !canDelete(n));
        del.classList.toggle('flex', canDelete(n));
        document.querySelector('[data-action="copy-link"]').disabled = !n.id;

        renderMeta();
        renderShareControl();
        renderStatus();
        renderRevisionBits();
        applyView();
        icons();
    }

    function openNoteObject(note, etag) {
        state.current = {
            id: note.id && !String(note.id).startsWith('local-') ? note.id : null,
            localId: note.id && String(note.id).startsWith('local-') ? note.id : null,
            title: note.title || '',
            markdown: note.markdown || '',
            shared: !!note.shared,
            sharedWith: peopleList(note).slice(),
            lockEdit: !!note.lockEdit,
            lockCheck: !!note.lockCheck,
            owner: note.owner,
            source: note.source || 'manual',
            meetingCode: note.meetingCode || '',
            createdAt: note.createdAt,
            updatedAt: note.updatedAt,
            updatedBy: note.updatedBy,
            etag: etag || null
        };
        state.dirty = false;
        state.peopleOpen = false;
        state.saveError = '';
        state.conflict = null;
        clearTimeout(state.saveTimer);
        renderEditor();
        renderList();
    }

    // Saves pending changes before switching away. Resolves to true when it is safe to leave.
    async function flushBeforeLeaving() {
        if (state.liveLock) {
            toast('Stop Live Notes before switching notes.');
            return false;
        }
        if (state.conflict) {
            return confirm('This note has a conflict that is not resolved. Leave it and lose your unsaved changes?');
        }
        if (state.dirty || state.saving) {
            state.saveError = '';
            for (let i = 0; i < 1200 && (state.saving || state.dirty) && !state.saveError && !state.conflict; i++) {
                if (state.saving) {
                    await new Promise((r) => setTimeout(r, 50));
                } else {
                    clearTimeout(state.saveTimer);
                    await saveNow({ force: true });
                }
            }
            clearTimeout(state.saveTimer);
            if (state.conflict) {
                return confirm('Someone else changed this note. Leave it and lose your unsaved changes?');
            }
            if (state.dirty || state.saveError) {
                return confirm('Your latest changes could not be saved. Leave this note anyway?');
            }
        }
        return true;
    }

    async function openNote(id, opts) {
        const options = opts || {};
        if (state.current && state.current.id === id && !options.force) {
            setPane('editor');
            return;
        }
        if (!(await flushBeforeLeaving())) return;
        const seq = ++state.openSeq;
        state.current = null;
        showEditorState('loading');
        setPane('editor');
        renderList();
        try {
            if (String(id).startsWith('local-')) throw new ApiError(0, 'Made offline');
            const data = await api(`${API}?id=${encodeURIComponent(id)}`);
            if (seq !== state.openSeq) return;
            // An edit made offline that hasn't synced yet wins over the server copy (it syncs, with conflict checks, shortly).
            const waiting = Offline.outbox()[data.note.id];
            openNoteObject(waiting ? Object.assign({}, data.note, { title: waiting.title, markdown: waiting.markdown }) : data.note, waiting ? (waiting.baseEtag || data.etag) : data.etag);
            if (!waiting) Offline.saveNote(data.note, data.etag);
            setUrlId(data.note.id);
            state.comments = [];
            loadBacklinks();
            loadComments().then(() => {
                if (new URLSearchParams(window.location.search).get('comments') && state.current && state.current.id === data.note.id) openComments();
            });
            if (!state.notes.some((n) => n.id === data.note.id)) {
                upsertSummary(data.note);
                renderList();
            }
        } catch (e) {
            if (seq !== state.openSeq) return;
            const saved = e.status === 0 ? Offline.readNote(id) : null;
            if (saved) {
                const waiting = Offline.outbox()[id];
                openNoteObject(waiting ? Object.assign({}, saved.note, { title: waiting.title, markdown: waiting.markdown }) : saved.note, waiting ? waiting.baseEtag : saved.etag);
                setUrlId(id);
                if (!String(id).startsWith('local-')) toast('You’re offline. This is the copy saved on this device.', 'offline');
                return;
            }
            state.current = null;
            setUrlId(null);
            if (e.status === 0) {
                renderEditor();
                if (!isDesktop()) setPane('list');
                toast('You’re offline, and this note isn’t saved on this device yet.', 'error');
                return;
            }
            renderEditor();
            if (!isDesktop()) setPane('list');
            if (e.status !== 401) toast(e.message, 'error');
        }
    }

    async function newNote() {
        if (!(await flushBeforeLeaving())) return;
        state.openSeq++;
        openNoteObject({ id: null, title: '', markdown: '', shared: false, sharedWith: [], lockEdit: false, lockCheck: false, owner: state.user.name, source: 'manual' }, null);
        setUrlId(null);
        setPane('editor');
        setTimeout(() => $('note-title').focus(), 30);
    }

    function closeToList() {
        setPane('list');
        renderList();
    }

    // --- SAVING ---
    function markDirty() {
        const n = state.current;
        if (!n || !canEdit(n)) return;
        n.title = $('note-title').value;
        n.markdown = $('note-body').value;
        state.dirty = true;
        state.saveError = '';
        renderStatus();
        scheduleSave();
    }

    function scheduleSave(delay) {
        clearTimeout(state.saveTimer);
        state.saveTimer = setTimeout(saveNow, delay === undefined ? AUTOSAVE_MS : delay);
    }

    async function saveNow(opts) {
        const options = opts || {};
        const n = state.current;
        clearTimeout(state.saveTimer);
        if (!n || state.conflict) return;
        if (state.saving) {
            state.saveAgain = true;
            return;
        }
        if (!state.dirty && !options.force) return;
        if (!n.id && !n.title.trim() && !n.markdown.trim() && !options.force) {
            // Nothing worth creating yet.
            state.dirty = false;
            renderStatus();
            return;
        }

        const snapshot = { title: n.title, markdown: n.markdown, shared: n.shared, sharedWith: peopleList(n).slice(), lockEdit: !!n.lockEdit, lockCheck: !!n.lockCheck };
        const note = n;
        state.saving = true;
        state.saveAgain = false;
        state.saveError = '';
        renderStatus();
        try {
            let data;
            if (navigator.onLine === false) throw new ApiError(0, 'Offline');
            if (Offline.queuedFor(note)) {
                // An offline edit for this note is still waiting: keep queueing until it has synced.
                throw new ApiError(0, 'Waiting to sync');
            }
            if (!note.id) {
                data = await api(API, { method: 'POST', body: { title: snapshot.title, markdown: snapshot.markdown, shared: snapshot.shared, sharedWith: snapshot.sharedWith, lockEdit: snapshot.lockEdit, lockCheck: snapshot.lockCheck } });
            } else {
                const body = { id: note.id, title: snapshot.title, markdown: snapshot.markdown };
                if (state.nextVia) { body.via = state.nextVia; state.nextVia = null; }
                if (canShare(note)) Object.assign(body, { shared: snapshot.shared, sharedWith: snapshot.sharedWith, lockEdit: snapshot.lockEdit, lockCheck: snapshot.lockCheck });
                if (!options.overwrite && note.etag) body.etag = note.etag;
                data = await api(API, { method: 'PUT', body });
            }
            if (state.current !== note) {
                // User moved on; just keep the list in sync.
                upsertSummary(data.note);
                return;
            }
            const wasNew = !note.id;
            note.id = data.note.id;
            note.etag = data.etag;
            Offline.saveNote(Object.assign({}, data.note, { title: snapshot.title, markdown: snapshot.markdown }), data.etag);
            note.owner = data.note.owner;
            note.shared = !!data.note.shared;
            note.sharedWith = peopleList(data.note).slice();
            note.lockEdit = !!data.note.lockEdit;
            note.lockCheck = !!data.note.lockCheck;
            note.approved = data.note.approved || null;
            note.createdAt = data.note.createdAt;
            note.updatedAt = data.note.updatedAt;
            note.updatedBy = data.note.updatedBy;
            note.source = data.note.source;
            note.meetingCode = data.note.meetingCode;
            if ((snapshot.shared !== note.shared || snapshot.lockEdit !== note.lockEdit || snapshot.lockCheck !== note.lockCheck) && canShare(note)) {
                // The server refused the change.
                toast('Only the owner or a host can change sharing.', 'error');
            }
            state.dirty = note.title !== snapshot.title || note.markdown !== snapshot.markdown;
            upsertSummary(Object.assign({}, data.note, { title: data.note.title, markdown: snapshot.markdown }));
            if (wasNew) setUrlId(note.id);
            renderMeta();
            renderShareControl();
            const del = $('btn-delete');
            del.classList.toggle('hidden', !canDelete(note));
            del.classList.toggle('flex', canDelete(note));
            document.querySelector('[data-action="copy-link"]').disabled = !note.id;
            renderList();
        } catch (e) {
            if (state.current !== note) return;
            if (e.status === 0) {
                // No connection: keep it on this device and send it when the connection is back.
                Offline.queue(note);
                state.dirty = note.title !== snapshot.title || note.markdown !== snapshot.markdown;
                renderList();
                if (navigator.onLine !== false) setTimeout(() => Offline.flush(), 3000);
            } else if (e.status === 409) {
                state.conflict = { note: e.data.note || null, etag: e.data.etag || null };
                showModal('conflict-modal');
                icons();
            } else {
                state.saveError = e.message;
            }
        } finally {
            if (state.current === note) {
                state.saving = false;
                renderStatus();
                if (!state.conflict && !state.saveError && (state.saveAgain || state.dirty)) {
                    scheduleSave(state.saveAgain ? 0 : AUTOSAVE_MS);
                }
            } else {
                state.saving = false;
            }
            state.saveAgain = false;
        }
    }

    async function resolveConflict(choice) {
        const n = state.current;
        const conflict = state.conflict;
        hideModal('conflict-modal');
        if (!n || !conflict) return;
        state.conflict = null;
        if (choice === 'theirs') {
            if (conflict.note && conflict.etag) {
                openNoteObject(conflict.note, conflict.etag);
                toast('Loaded the latest version');
            } else {
                await openNote(n.id, { force: true });
            }
            return;
        }
        state.dirty = true;
        await saveNow({ overwrite: true, force: true });
        if (!state.dirty && !state.saveError) toast('Your version was saved');
    }

    // Saves a sharing or lock change right away (a brand-new empty note keeps it until it is first saved).
    async function persistSharing(message) {
        const n = state.current;
        renderShareControl();
        if (!n.id && !n.title.trim() && !n.markdown.trim()) return;
        state.dirty = true;
        await saveNow({ force: true });
        if (message && !state.saveError && !state.conflict) toast(message);
        renderEditor();
    }

    async function setVisibility(mode) {
        const n = state.current;
        if (!n || !canShare(n) || visibilityOf(n) === mode) return;
        if (mode === 'private') { n.shared = false; n.sharedWith = []; state.peopleOpen = false; }
        else if (mode === 'people') { n.shared = false; state.peopleOpen = true; }
        else { n.shared = true; state.peopleOpen = false; }
        await persistSharing(mode === 'shared' ? 'Shared with everyone' : mode === 'private' ? 'Note is now private' : null);
    }

    async function togglePerson(name) {
        const n = state.current;
        if (!n || !canShare(n)) return;
        const set = new Set(peopleList(n));
        if (set.has(name)) set.delete(name); else set.add(name);
        n.sharedWith = [...set];
        await persistSharing(set.has(name) ? `Shared with ${name}` : `${name} can no longer see this note`);
    }

    async function setLock(kind, on) {
        const n = state.current;
        if (!n || !canShare(n)) return;
        if (kind === 'edit') n.lockEdit = on; else n.lockCheck = on;
        await persistSharing(kind === 'edit' ? (on ? 'Editing locked' : 'Editing unlocked') : (on ? 'Checking off locked' : 'Checking off unlocked'));
    }

    // --- CHECKLISTS ---
    // Mirrors the server's reading of "- [ ] item" lines, so the n-th tick box is the n-th item.
    function taskItemsOf(markdown) {
        const items = [];
        let fence = null;
        String(markdown || '').split('\n').forEach((line) => {
            const f = line.match(/^\s*(```|~~~)/);
            if (f) { fence = fence === f[1] ? null : fence || f[1]; return; }
            if (fence) return;
            const m = line.match(/^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s?(.*)$/);
            if (m) items.push({ checked: m[1] !== ' ', text: m[2].trim() });
        });
        return items;
    }

    function enhanceChecklist(box) {
        const n = state.current;
        const boxes = box.querySelectorAll('input[type="checkbox"]');
        if (!n || !boxes.length) return;
        const items = taskItemsOf($('note-body').value);
        const usable = n.id && !state.liveLock && canCheck(n) && boxes.length === items.length;
        boxes.forEach((cb, i) => {
            cb.dataset.task = String(i);
            cb.disabled = !usable;
            cb.style.cursor = usable ? 'pointer' : 'default';
            cb.style.width = cb.style.height = '1.25rem';
            if (!usable) cb.title = !n.id ? 'Save the note first' : !canCheck(n) ? 'Checking off is locked on this note' : '';
        });
        box.querySelectorAll('li:has(> input[type="checkbox"])').forEach((li) => {
            const cb = li.querySelector(':scope > input[type="checkbox"]');
            li.classList.toggle('task-done', !!cb && cb.checked);
        });
    }

    // Adopts a newer saved version of the open note (from a tick, or another device).
    function applyServerNote(note, etag) {
        const n = state.current;
        if (!n || n.id !== note.id) return;
        Object.assign(n, {
            title: note.title, markdown: note.markdown, etag,
            shared: !!note.shared, sharedWith: peopleList(note).slice(), lockEdit: !!note.lockEdit, lockCheck: !!note.lockCheck,
            updatedAt: note.updatedAt, updatedBy: note.updatedBy
        });
        const body = $('note-body');
        const title = $('note-title');
        if (body.value !== n.markdown) {
            const s = body.selectionStart, e = body.selectionEnd;
            body.value = n.markdown;
            try { body.setSelectionRange(Math.min(s, n.markdown.length), Math.min(e, n.markdown.length)); } catch (err) { /* not focused */ }
        }
        if (title.value !== n.title && document.activeElement !== title) title.value = n.title;
        upsertSummary(note);
        renderMeta();
        renderEditor();
        renderList();
    }

    async function tickItem(index, checked, cb) {
        const n = state.current;
        if (!n || !n.id) return;
        try {
            // Make sure the server has what is on screen first, so the item numbers agree.
            if (state.dirty || state.saving) {
                await saveNow({ force: true });
                for (let i = 0; i < 40 && state.saving; i++) await new Promise((r) => setTimeout(r, 100));
                if (state.conflict || state.saveError) { cb.checked = !checked; return; }
            }
            const items = taskItemsOf($('note-body').value);
            const data = await api(API, { method: 'PUT', body: { id: n.id, action: 'toggle', index, checked, text: items[index] && items[index].text } });
            applyServerNote(data.note, data.etag);
        } catch (e) {
            if (e.status === 409 && e.data && e.data.note) {
                applyServerNote(e.data.note, e.data.etag);
                toast('The list just changed, so I refreshed it. Tap again.');
            } else {
                cb.checked = !checked;
                if (e.status !== 401) toast(e.message, 'error');
            }
        }
    }

    // Keeps the open note up to date when someone else ticks or edits it on another device.
    let syncBusy = false;
    async function syncOpenNote() {
        const n = state.current;
        if (syncBusy || !n || !n.id || state.dirty || state.saving || state.conflict || state.liveLock || document.hidden || Offline.queuedFor(n)) return;
        syncBusy = true;
        try {
            const data = await api(`${API}?id=${encodeURIComponent(n.id)}`);
            if (state.current === n && !state.dirty && !state.saving && data.etag !== n.etag) applyServerNote(data.note, data.etag);
        } catch (e) {
            if (e.status === 404 && state.current === n) {
                toast('This note was deleted or is no longer shared with you.', 'error');
                state.current = null;
                state.dirty = false;
                setUrlId(null);
                renderEditor();
                await loadList();
                closeToList();
            }
        } finally {
            syncBusy = false;
        }
    }

    async function deleteNote() {
        const n = state.current;
        if (!n || !canDelete(n)) return;
        const label = n.title.trim() || 'Untitled note';
        if (!confirm(`Delete “${label}”? This cannot be undone.`)) return;
        clearTimeout(state.saveTimer);
        try {
            await api(`${API}?id=${encodeURIComponent(n.id)}`, { method: 'DELETE' });
            state.notes = state.notes.filter((x) => x.id !== n.id);
            state.current = null;
            state.dirty = false;
            setUrlId(null);
            renderEditor();
            closeToList();
            toast('Note deleted');
        } catch (e) {
            if (e.status !== 401) toast(e.message, 'error');
        }
    }

    // --- FORMATTING TOOLBAR ---
    function replaceRange(ta, start, end, text, selStart, selEnd) {
        ta.focus();
        ta.setSelectionRange(start, end);
        let ok = false;
        try { ok = document.execCommand('insertText', false, text); } catch (e) { ok = false; }
        if (!ok || ta.value.slice(start, start + text.length) !== text) {
            ta.setRangeText(text, start, end, 'end');
        }
        ta.setSelectionRange(selStart, selEnd);
        markDirty();
        schedulePreview();
    }

    function wrapSelection(ta, before, after, fallback) {
        const s = ta.selectionStart;
        const e = ta.selectionEnd;
        const selected = ta.value.slice(s, e) || fallback;
        replaceRange(ta, s, e, before + selected + after, s + before.length, s + before.length + selected.length);
    }

    function prefixLines(ta, prefix, pattern) {
        const v = ta.value;
        const s = ta.selectionStart;
        const e = ta.selectionEnd;
        const lineStart = v.lastIndexOf('\n', s - 1) + 1;
        let lineEnd = v.indexOf('\n', e > s && v[e - 1] === '\n' ? e - 1 : e);
        if (lineEnd === -1) lineEnd = v.length;
        const lines = v.slice(lineStart, lineEnd).split('\n');
        const all = lines.every((l) => pattern.test(l));
        const out = lines.map((l) => (all ? l.replace(pattern, '') : prefix + l.replace(/^(#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+)/, ''))).join('\n');
        replaceRange(ta, lineStart, lineEnd, out, lineStart + out.length, lineStart + out.length);
    }

    function insertBlock(ta, block, selectFrom, selectLen) {
        const v = ta.value;
        const s = ta.selectionStart;
        const e = ta.selectionEnd;
        const before = v.slice(0, s);
        let lead = '';
        if (before.length && !before.endsWith('\n\n')) lead = before.endsWith('\n') ? '\n' : '\n\n';
        const after = v.slice(e);
        const trail = after.startsWith('\n') ? '\n' : '\n\n';
        const text = lead + block + (after.length ? trail : '\n');
        const at = s + lead.length + selectFrom;
        replaceRange(ta, s, e, text, at, at + selectLen);
    }

    function applyFormat(kind) {
        const ta = $('note-body');
        if (!state.current || !canEdit(state.current) || ta.readOnly) return;
        if (kind === 'remind') return openRemind();
        if (state.view === 'preview') { state.view = 'edit'; applyView(); }
        if (live && !isRaw()) {
            // Do the change on the textarea at the live editor's caret, then show it in the live editor again.
            const c = live.caret() || { start: ta.value.length, end: ta.value.length };
            live.remember();
            ta.setSelectionRange(c.start, c.end);
            if (document.activeElement === live.el) live.el.blur();
            formatTextarea(ta, kind);
            live.focusAt(ta.selectionStart, ta.selectionEnd);
            return;
        }
        formatTextarea(ta, kind);
    }

    function formatTextarea(ta, kind) {
        switch (kind) {
            case 'bold': return wrapSelection(ta, '**', '**', 'bold text');
            case 'italic': return wrapSelection(ta, '_', '_', 'italic text');
            case 'heading': return prefixLines(ta, '## ', /^#{1,6}\s+/);
            case 'bullet': return prefixLines(ta, '- ', /^[-*+]\s+(?!\[[ xX]\])/);
            case 'checklist': return prefixLines(ta, '- [ ] ', /^[-*+]\s+\[[ xX]\]\s+/);
            case 'table': {
                const table = '| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |';
                return insertBlock(ta, table, 2, 8);
            }
            case 'link': {
                const s = ta.selectionStart;
                const e = ta.selectionEnd;
                const text = ta.value.slice(s, e);
                if (/^https?:\/\/\S+$/.test(text)) {
                    const out = `[link text](${text})`;
                    return replaceRange(ta, s, e, out, s + 1, s + 10);
                }
                const label = text || 'link text';
                const out = `[${label}](https://)`;
                const urlAt = s + label.length + 3;
                return replaceRange(ta, s, e, out, urlAt, urlAt + 8);
            }
            default: return undefined;
        }
    }

    // --- SHARE ACTIONS ---
    async function shareAction(action) {
        const n = state.current;
        if (!n) return;
        closeMenus();
        if (action === 'send-chat') { closeMenus(); return openSendToChat(); }
        if (action === 'copy-link') {
            if (!n.id) { toast('Save the note first', 'error'); return; }
            const ok = await copyText(`${window.location.origin}/notes/?id=${encodeURIComponent(n.id)}`);
            toast(ok ? (n.shared ? 'Link copied' : 'Link copied · only the people it is shared with can open it') : 'Could not copy', ok ? undefined : 'error');
        } else if (action === 'copy-markdown') {
            const ok = await copyText($('note-body').value);
            toast(ok ? 'Markdown copied' : 'Could not copy', ok ? undefined : 'error');
        } else if (action === 'download') {
            const md = $('note-body').value;
            const title = $('note-title').value;
            const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileNameFor(title);
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast('Download started');
        }
    }

    // --- MENUS ---
    function closeMenus() {
        ['share', 'ai', 'more'].forEach((name) => {
            $(`menu-${name}`).classList.add('hidden');
            $(`btn-${name}`).setAttribute('aria-expanded', 'false');
        });
    }

    function toggleMenu(name) {
        const menu = $(`menu-${name}`);
        const open = menu.classList.contains('hidden');
        closeMenus();
        if (open) {
            menu.classList.remove('hidden');
            $(`btn-${name}`).setAttribute('aria-expanded', 'true');
        }
    }

    // --- AI ---
    function openAsk(mode, target) {
        closeMenus();
        state.askMode = mode === 'diagram' ? 'diagram' : 'ask';
        state.askTarget = target || null;
        const diagram = state.askMode === 'diagram';
        $('ask-title').textContent = target ? 'Change with AI' : diagram ? 'Make a diagram' : 'Ask AI';
        $('ask-hint').textContent = target
            ? 'Say what to change in this diagram. For example: swap Lily and Amelia, or add row 15 with Grandma in 15C.'
            : diagram
            ? 'For example: a seating chart for our flight to Kraków, the stage placement for Act 1, or a rehearsal timeline. The AI puts it in the right place in the note.'
            : 'Ask a question, or tell the AI what to change. For example: add a packing list under Trip, or fix the dates in the schedule. You approve every change first.';
        $('ask-submit').innerHTML = diagram ? '<i data-lucide="layout-grid" class="w-4 h-4"></i> Draw it' : '<i data-lucide="sparkles" class="w-4 h-4"></i> Ask';
        showModal('ask-modal');
        icons();
        setTimeout(() => $('ask-instruction').focus(), 30);
    }

    function runAi(mode, instruction, target) {
        const n = state.current;
        if (!n) return;
        closeMenus();
        if (state.ai && state.ai.controller) state.ai.controller.abort();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
        const ai = { mode, status: 'loading', markdown: '', truncated: false, error: '', controller, noteRef: n };
        state.ai = ai;
        renderAi();
        showModal('ai-modal');
        setAiBusy(true);

        api(AI_API, {
            method: 'POST',
            body: {
                mode, markdown: $('note-body').value, title: $('note-title').value, id: n.id || undefined,
                instruction: mode === 'ask' || mode === 'diagram' ? instruction : undefined,
                editable: canEdit(n) && !state.liveLock,
                target: target ? target.text : undefined
            },
            signal: controller.signal
        }).then((data) => {
            if (state.ai !== ai) return;
            ai.status = 'done';
            ai.markdown = String(data.markdown || '');
            ai.truncated = !!data.truncated;
            ai.remembered = Array.isArray(data.remembered) ? data.remembered : [];
            ai.forgot = Array.isArray(data.forgot) ? data.forgot : [];
            ai.read = Number(data.read) || 0;
            ai.edits = Array.isArray(data.edits) && data.edits.length ? data.edits.map((e) => ({ ...e, on: true })) : null;
            ai.target = data.target || (target && target.text) || '';
        }).catch((e) => {
            if (state.ai !== ai) return;
            ai.status = 'error';
            ai.error = e && e.name === 'AbortError' ? 'The AI took too long to answer. Please try again.' : (e.message || 'Something went wrong.');
        }).finally(() => {
            clearTimeout(timer);
            if (state.ai !== ai) return;
            ai.controller = null;
            setAiBusy(false);
            renderAi();
        });
    }

    function setAiBusy(busy) {
        const btn = $('btn-ai');
        btn.disabled = busy;
        btn.innerHTML = busy
            ? '<i data-lucide="loader-circle" class="w-4 h-4 spin"></i><span>Working…</span>'
            : '<i data-lucide="sparkles" class="w-4 h-4"></i><span>AI</span>';
        icons();
    }

    function aiButton(action, label, icon, primary, disabled) {
        return `<button type="button" data-action="${action}" ${disabled ? 'disabled' : ''} class="min-h-[44px] px-4 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-30 disabled:pointer-events-none ${primary ? 'bg-black text-white hover:bg-gray-800 shadow-md' : 'border border-gray-200 text-gray-700 hover:border-black hover:text-black'}"><i data-lucide="${icon}" class="w-4 h-4"></i>${label}</button>`;
    }

    function openMemory() {
        closeMenus();
        if (state.ai && state.ai.controller) state.ai.controller.abort();
        const ai = { mode: 'memory', status: 'memory-loading', memory: null, error: '' };
        state.ai = ai;
        renderAi();
        showModal('ai-modal');
        loadMemory(ai, { mode: 'memory' });
    }

    function loadMemory(ai, body) {
        api(AI_API, { method: 'POST', body }).then((data) => {
            if (state.ai !== ai) return;
            ai.status = 'memory';
            ai.memory = { me: data.me || [], family: data.family || [] };
        }).catch((e) => {
            if (state.ai !== ai) return;
            ai.status = 'error';
            ai.error = e.message || 'Could not open the AI memory.';
        }).finally(() => { if (state.ai === ai) renderAi(); });
    }

    function memoryList(facts, scope, empty) {
        if (!facts.length) return `<p class="text-sm text-gray-400 font-light py-2">${empty}</p>`;
        return '<ul class="divide-y divide-gray-100">' + facts.map((f, i) => `
            <li class="py-2.5 flex items-start gap-3">
                <span class="flex-1 text-sm text-gray-700">${escapeHtml(f.text)}${scope === 'family' && f.by ? `<span class="block text-[11px] text-gray-400 mt-0.5">Saved for ${escapeHtml(f.by)}</span>` : ''}</span>
                <button type="button" data-action="ai-forget" data-scope="${scope}" data-index="${i}" title="Forget this" aria-label="Forget this" class="shrink-0 w-9 h-9 -my-1 rounded-full flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
            </li>`).join('') + '</ul>';
    }

    function renderAi() {
        const ai = state.ai;
        if (!ai) return;
        $('ai-title').textContent = AI_LABELS[ai.mode] || 'Result';
        const body = $('ai-body');
        const actions = $('ai-actions');
        if (ai.status === 'memory-loading' || ai.status === 'memory') {
            body.innerHTML = ai.status === 'memory-loading'
                ? '<div class="py-10 flex justify-center"><i data-lucide="loader-circle" class="w-5 h-5 spin text-black"></i></div>'
                : `<p class="text-sm text-gray-500 font-light mb-4">The AI keeps these facts between requests and uses them in every note. Ask it to remember something (for example "remember that Lily plays Annie"), or tap the bin to forget.</p>
                   <h4 class="text-[10px] font-mono uppercase tracking-widest text-gray-400 mb-1">Just for you</h4>${memoryList(ai.memory.me, 'me', 'Nothing yet.')}
                   <h4 class="text-[10px] font-mono uppercase tracking-widest text-gray-400 mt-5 mb-1">For the whole family</h4>${memoryList(ai.memory.family, 'family', 'Nothing yet.')}`;
            actions.innerHTML = '<div class="hidden sm:block"></div>' + aiButton('ai-discard', 'Close', 'x', false);
            icons();
            return;
        }
        if (ai.status === 'done' && ai.edits) {
            $('ai-title').textContent = 'Proposed changes';
            const current = $('note-body').value;
            body.innerHTML = `<p class="text-sm text-gray-700 mb-4">${escapeHtml(ai.markdown)}</p><div class="space-y-3" id="ai-edits"></div>` +
                `<p class="mt-4 text-xs text-gray-400 font-light">Untick anything you don't want. Nothing changes until you tap Apply.</p>`;
            const list = $('ai-edits');
            ai.edits.forEach((e, i) => {
                const plan = planEdit(current, e, ai.target);
                if (!plan) e.on = false;
                const where = { insert_after: 'Add', insert_before: 'Add', replace: 'Change', delete: 'Remove', append: 'Add at the end', prepend: 'Add at the top' }[e.action] || 'Change';
                const anchor = (e.action === 'insert_after' || e.action === 'insert_before') && e.find
                    ? ` ${e.action === 'insert_after' ? 'after' : 'before'} “${escapeHtml(clipText(e.find === '@target' ? 'the selected part' : e.find.split('\n')[0], 60))}”` : '';
                const card = document.createElement('label');
                card.className = 'block border border-gray-100 rounded-2xl p-3 cursor-pointer' + (plan ? '' : ' opacity-50');
                card.innerHTML = `<div class="flex items-center gap-2 text-xs font-medium text-gray-500 mb-2">
                        <input type="checkbox" data-edit="${i}" ${e.on ? 'checked' : ''} ${plan ? '' : 'disabled'} class="w-4 h-4 accent-black">
                        <span>${where}${anchor}</span>${plan ? '' : '<span class="text-amber-600">· this spot is gone</span>'}</div>` +
                    ((e.action === 'replace' || e.action === 'delete') && plan ? `<div class="ai-old">${escapeHtml(clipText(current.slice(plan.start, plan.end), 600))}</div>` : '') +
                    (e.text ? '<div class="ai-new md-preview"></div>' : '');
                list.appendChild(card);
                if (e.text) setMarkdownHtml(card.querySelector('.ai-new'), e.text);
            });
            const n = ai.edits.filter((e) => e.on).length;
            actions.innerHTML = '<div class="hidden sm:block"></div>' + aiButton('ai-apply-edits', n ? `Apply ${n === 1 ? 'change' : n + ' changes'}` : 'Nothing to apply', 'wand-sparkles', true, !n || !canEdit(state.current) || state.current !== ai.noteRef) + aiButton('ai-discard', 'Discard', 'x', false);
            icons();
            return;
        }
        if (ai.global) $('ai-title').textContent = 'Answer from your notes';
        if (ai.status === 'loading') {
            body.innerHTML = `
                <div class="py-10 flex flex-col items-center justify-center gap-3 text-center">
                    <div class="w-12 h-12 rounded-2xl bg-gray-50 border border-gray-100 flex items-center justify-center"><i data-lucide="loader-circle" class="w-5 h-5 spin text-black"></i></div>
                    <p class="text-sm text-black font-medium">Working on it&hellip;</p>
                    <p class="text-xs text-gray-400 font-light">This can take up to a minute for long notes.</p>
                </div>`;
            actions.innerHTML = '<div class="hidden sm:block"></div>' + aiButton('ai-discard', 'Cancel', 'x', false);
        } else if (ai.status === 'error') {
            body.innerHTML = `
                <div class="bg-red-50 border border-red-100 text-red-600 rounded-2xl p-4 text-sm flex items-start gap-2">
                    <i data-lucide="circle-alert" class="w-4 h-4 shrink-0 mt-0.5"></i><span id="ai-error">${escapeHtml(ai.error)}</span>
                </div>`;
            actions.innerHTML = '<div class="hidden sm:block"></div>' + aiButton('ai-discard', 'Close', 'x', false);
        } else {
            const editable = canEdit(state.current) && state.current === ai.noteRef;
            body.innerHTML = (ai.truncated ? '<div class="mb-4 bg-amber-50 border border-amber-100 text-amber-700 rounded-2xl p-3 text-xs flex items-center gap-2"><i data-lucide="triangle-alert" class="w-3.5 h-3.5 shrink-0"></i>The answer was cut short because it was very long.</div>' : '') +
                '<div id="ai-result" class="md-preview"></div>' +
                ((ai.remembered && ai.remembered.length) || (ai.forgot && ai.forgot.length) || ai.read
                    ? `<div class="mt-5 pt-4 border-t border-gray-100 space-y-1.5 text-xs text-gray-500">${ai.read ? `<p class="flex items-center gap-2"><i data-lucide="files" class="w-3.5 h-3.5 shrink-0"></i>Looked at ${ai.read} other note${ai.read === 1 ? '' : 's'}</p>` : ''}${(ai.remembered || []).map((m) => `<p class="flex items-start gap-2"><i data-lucide="brain" class="w-3.5 h-3.5 shrink-0 mt-0.5"></i><span>Remembered${m.scope === 'family' ? ' for the family' : ''}: ${escapeHtml(m.text)}</span></p>`).join('')}${(ai.forgot || []).map((m) => `<p class="flex items-start gap-2"><i data-lucide="brain" class="w-3.5 h-3.5 shrink-0 mt-0.5"></i><span>Forgot: ${escapeHtml(m.text)}</span></p>`).join('')}</div>`
                    : '');
            setMarkdownHtml($('ai-result'), ai.markdown);
            if (ai.global) {
                $('ai-title').textContent = 'Answer from your notes';
                actions.innerHTML = '<div class="hidden sm:block"></div>' + aiButton('ai-copy', 'Copy', 'copy', false) + aiButton('ai-discard', 'Close', 'x', false);
                icons();
                return;
            }
            const insertLabel = ai.mode === 'summarize' ? 'Insert summary' : ai.mode === 'action_items' ? 'Insert items' : 'Insert at end';
            actions.innerHTML =
                aiButton('ai-replace', 'Replace note', 'replace', true, !editable) +
                aiButton('ai-insert', insertLabel, 'list-plus', false, !editable) +
                aiButton('ai-copy', 'Copy', 'copy', false) +
                aiButton('ai-discard', 'Discard', 'x', false);
        }
        icons();
    }

    // --- SEND TO A CHAT: posts the note's link (the chat shows it as a card) with an optional message ---
    async function openSendToChat() {
        const n = state.current;
        if (!n) return;
        if (!n.id || state.dirty) await saveNow({ force: true });
        if (!n.id) return toast('Save the note first.', 'warn');
        $('chat-msg').value = '';
        $('chat-rooms').innerHTML = '<p class="text-sm text-gray-400">Loading chats…</p>';
        const who = n.shared ? 'Everyone in the family can open it.' : peopleList(n).length ? `Only ${[n.owner, ...peopleList(n)].join(', ')} can open it.` : 'Only you can open it right now; change “Who can see it” to share it.';
        $('chat-hint').textContent = `The chat shows a card for this note. ${who}`;
        showModal('chat-modal');
        try {
            const data = await api('/.netlify/functions/group?rooms=1');
            $('chat-rooms').innerHTML = (data.rooms || []).map((r) => `<button type="button" data-room="${escapeHtml(r.id)}" class="w-full text-left px-4 py-3 rounded-2xl border border-gray-100 hover:border-black flex items-center gap-3">
                <i data-lucide="message-circle" class="w-4 h-4 text-gray-400"></i><span class="flex-1"><span class="block text-sm font-medium text-black">${escapeHtml(r.name)}</span><span class="block text-[11px] text-gray-400">${escapeHtml((r.members || []).join(', '))}</span></span></button>`).join('');
            icons();
        } catch (e) { $('chat-rooms').innerHTML = `<p class="text-sm text-red-600">${escapeHtml(e.message)}</p>`; }
    }
    async function sendToChat(room, btn) {
        const n = state.current;
        btn.disabled = true;
        const msg = $('chat-msg').value.trim();
        try {
            await api('/.netlify/functions/group', { method: 'POST', body: { room, text: `${msg ? msg + '\n' : ''}${location.origin}/notes/?id=${n.id}` } });
            hideModal('chat-modal');
            toast('Sent to the chat');
        } catch (e) { btn.disabled = false; toast(e.message, 'error'); }
    }

    // --- EDITOR PACK: selection bar, slash commands, [[note links]], templates ---
    const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const inDays = (n) => isoDate(new Date(Date.now() + n * 86400000));

    const TEMPLATES = [
        { id: 'video', name: 'Video plan', icon: 'clapperboard', md: () => `# Video: \n\n**Channel:** The Chowaniec Family\n**Filming day:** ${inDays(7)}\n**Who's in it:** \n\n## Idea\n\n\n## Script\n\n1. Intro\n2. \n3. Outro\n\n## Shot list\n\n| # | Shot | Who | Where | Props | Minutes |\n| --- | --- | --- | --- | --- | --- |\n| 1 | Intro | | | | 5 |\n| 2 | | | | | 5 |\n\n## To do\n\n- [ ] Write the script\n- [ ] Get props\n- [ ] Film\n- [ ] Edit\n- [ ] Post\n` },
        { id: 'shots', name: 'Shot list', icon: 'camera', md: () => `## Shot list\n\n| # | Shot | Who | Where | Props | Minutes |\n| --- | --- | --- | --- | --- | --- |\n| 1 | | | | | 5 |\n| 2 | | | | | 5 |\n| 3 | | | | | 5 |\n\n## Props to pack\n\n- [ ] \n` },
        { id: 'meeting', name: 'Meeting agenda', icon: 'users', md: () => `# Meeting: \n\n**When:** ${inDays(1)}\n\n\`\`\`agenda\n{"title":"Agenda","items":[{"label":"Updates","minutes":5},{"label":"Main topic","minutes":10},{"label":"Who does what","minutes":5}]}\n\`\`\`\n\n## Notes\n\n\n## Decisions\n\n- \n\n## To-dos\n\n- [ ] @\n` },
        { id: 'trip', name: 'Trip day', icon: 'plane', md: () => `# Trip day: \n\n\`\`\`countdown\n{"title":"Trip","events":[{"label":"Leave home","at":"${inDays(3)} 08:00"},{"label":"Takeoff","at":"${inDays(3)} 11:00"}]}\n\`\`\`\n\n## Schedule\n\n| Time | What | Where |\n| --- | --- | --- |\n| 08:00 | Leave home | |\n\n## Packing\n\n- [ ] Passports\n- [ ] Chargers\n- [ ] Snacks\n\n## Reminders\n\n- [ ] @family Check in for the flight ⏰ ${inDays(2)} 08:00\n` },
        { id: 'ambassador', name: 'Ambassador profile', icon: 'award', md: () => `# Ambassador: \n\n**Platform:** \n**Joined:** ${inDays(0)}\n\n## This month\n\n- [ ] Post 2 videos\n- [ ] Share the family channel once\n\n## Ideas\n\n- \n\n## Notes\n\n` },
        { id: 'packing', name: 'Packing list', icon: 'luggage', md: () => `# Packing list\n\n## Everyone\n\n- [ ] Passports\n- [ ] Chargers\n- [ ] Headphones\n\n## Clothes\n\n- [ ] \n\n## Snacks\n\n- [ ] \n` }
    ];

    // Inserts Markdown at the caret (on its own lines when it's a block), or fills an empty note. "¦" marks where the caret goes.
    function insertSnippet(snippet, from, to) {
        const ta = $('note-body');
        const text = ta.value;
        let start = from, end = to;
        if (start == null) {
            const c = live && !isRaw() ? live.caret() : { start: ta.selectionStart, end: ta.selectionEnd };
            start = c ? c.start : text.length; end = c ? c.end : text.length;
        }
        let out = snippet;
        const block = /\n/.test(snippet) || /^(#|\||```|>|-{3})/.test(snippet);
        if (block) {
            const before = text.slice(0, start), after = text.slice(end);
            if (before && !before.endsWith('\n')) out = '\n' + out;
            if (before && !/\n\n$/.test(before + (out.startsWith('\n') ? '\n' : '')) && /^(#|\||```)/.test(snippet)) out = '\n' + out;
            if (after && !after.startsWith('\n')) out += '\n';
        }
        let caretAt = out.indexOf('¦');
        out = out.replace('¦', '');
        if (live && !isRaw()) live.remember();
        ta.setRangeText(out, start, end, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        const pos = start + (caretAt >= 0 ? caretAt : out.length);
        if (live && !isRaw()) live.focusAt(pos);
        else { ta.focus(); ta.setSelectionRange(pos, pos); }
        markDirty();
        renderPreview();
    }

    function openTemplates(asNewNote) {
        closeMenus();
        state.tplNew = asNewNote === true;
        $('tpl-list').innerHTML = TEMPLATES.map((t) => `<button type="button" data-tpl="${t.id}" class="text-left p-4 rounded-2xl border border-gray-100 hover:border-black flex items-center gap-3">
            <span class="w-10 h-10 rounded-xl bg-gray-50 flex items-center justify-center shrink-0"><i data-lucide="${t.icon}" class="w-5 h-5"></i></span><span class="text-sm font-medium text-black">${escapeHtml(t.name)}</span></button>`).join('');
        showModal('tpl-modal');
        icons();
    }
    async function useTemplate(id) {
        const t = TEMPLATES.find((x) => x.id === id);
        hideModal('tpl-modal');
        if (!t) return;
        if (state.tplNew || !state.current || !canEdit(state.current)) {
            await newNote();
            if (!state.current) return;
        }
        const md = t.md();
        if (!$('note-body').value.trim()) {
            const title = (md.match(/^# (.*)$/m) || [])[1];
            if (title && !$('note-title').value.trim()) { $('note-title').value = title.replace(/:\s*$/, '') || t.name; $('note-title').dispatchEvent(new Event('input', { bubbles: true })); }
        }
        insertSnippet(md);
    }

    // Slash commands: type "/" at the start of a line (or after a space) for a quick menu.
    const SLASH = [
        { id: 'h', name: 'Heading', icon: 'heading', run: () => '## ¦' },
        { id: 'check', name: 'Checklist', icon: 'list-checks', run: () => '- [ ] ¦' },
        { id: 'bullet', name: 'Bullet list', icon: 'list', run: () => '- ¦' },
        { id: 'num', name: 'Numbered list', icon: 'list-ordered', run: () => '1. ¦' },
        { id: 'table', name: 'Table', icon: 'table', run: () => '| Column | Column |\n| --- | --- |\n| ¦ |  |' },
        { id: 'remind', name: 'Reminder', icon: 'alarm-clock', run: () => { openRemind(); return null; } },
        { id: 'countdown', name: 'Countdown', icon: 'timer', run: () => `\`\`\`countdown\n{"title":"¦Countdown","events":[{"label":"Big day","at":"${inDays(7)} 09:00"}]}\n\`\`\`` },
        { id: 'agenda', name: 'Agenda timer', icon: 'list-todo', run: () => '```agenda\n{"title":"Agenda","items":[{"label":"Updates","minutes":5},{"label":"Main topic","minutes":10}]}\n```' },
        { id: 'chart', name: 'Chart', icon: 'chart-column', run: () => '```diagram\n{"type":"chart","kind":"bar","title":"Chart","labels":["A","B","C"],"series":[{"name":"Count","values":[3,5,2]}]}\n```' },
        { id: 'seats', name: 'Seat chart', icon: 'armchair', run: () => '```diagram\n{"type":"seats","title":"Seats","columns":["A","B","C","","D","E","F"],"rows":{"from":1,"to":4},"seats":{}}\n```' },
        { id: 'layout', name: 'Placement layout', icon: 'layout-grid', run: () => '```diagram\n{"type":"layout","title":"Layout","width":10,"height":6,"top":"Back","bottom":"Front","items":[{"label":"Person","x":5,"y":3,"shape":"circle"}]}\n```' },
        { id: 'diagram', name: 'Diagram with AI…', icon: 'sparkles', run: () => { openAsk('diagram'); return null; } },
        { id: 'shots', name: 'Shot list', icon: 'camera', run: () => TEMPLATES[1].md().replace('| 1 | |', '| 1 | ¦|') },
        { id: 'link', name: 'Link to a note', icon: 'link-2', run: () => '[[¦' },
        { id: 'template', name: 'Template…', icon: 'layout-template', run: () => { openTemplates(); return null; } },
        { id: 'quote', name: 'Quote', icon: 'quote', run: () => '> ¦' },
        { id: 'divider', name: 'Divider', icon: 'minus', run: () => '---\n¦' },
        { id: 'code', name: 'Code block', icon: 'code', run: () => '```\n¦\n```' },
        { id: 'ask', name: 'Ask AI…', icon: 'message-square', run: () => { openAsk('ask'); return null; } }
    ];
    const pop = { kind: null, start: 0, query: '', items: [], index: 0 };

    function popupTrigger() {
        if (!live || isRaw() || !state.current || !canEdit(state.current) || aiTyping) return closePopup();
        const c = live.caret();
        if (!c || c.start !== c.end) return closePopup();
        const text = $('note-body').value;
        const ls = text.lastIndexOf('\n', c.start - 1) + 1;
        const before = text.slice(ls, c.start);
        let m = before.match(/(?:^|\s)\/([\w-]{0,20})$/);
        if (m) return openPopup('slash', c.start - m[1].length - 1, m[1]);
        m = before.match(/\[\[([^\]\n]{0,40})$/);
        if (m) return openPopup('link', c.start - m[1].length - 2, m[1]);
        closePopup();
    }
    function openPopup(kind, start, query) {
        pop.kind = kind; pop.start = start; pop.query = query;
        const q = query.toLowerCase();
        if (kind === 'slash') pop.items = SLASH.filter((s) => !q || s.name.toLowerCase().includes(q) || s.id.startsWith(q)).slice(0, 8);
        else pop.items = state.notes.filter((n) => n.id !== (state.current && state.current.id) && (!q || String(n.title).toLowerCase().includes(q))).slice(0, 7)
            .map((n) => ({ id: n.id, name: n.title || 'Untitled note', icon: 'file-text' }));
        if (!pop.items.length) return closePopup();
        pop.index = Math.min(pop.index, pop.items.length - 1);
        const menu = $('slash-menu');
        menu.innerHTML = `<p class="px-3 pt-2 pb-1 text-[10px] font-mono uppercase tracking-widest text-gray-400">${kind === 'slash' ? 'Insert' : 'Link to a note'}</p>` +
            pop.items.map((it, i) => `<button type="button" data-pop="${i}" class="w-full min-h-[40px] px-3 rounded-xl flex items-center gap-3 text-sm text-left ${i === pop.index ? 'bg-gray-100 text-black' : 'text-gray-700'}"><i data-lucide="${it.icon}" class="w-4 h-4 text-gray-400 shrink-0"></i><span class="truncate">${escapeHtml(it.name)}</span></button>`).join('');
        const r = live.rectAt(pop.start);
        menu.classList.remove('hidden');
        const h = menu.offsetHeight, w = menu.offsetWidth;
        let top = r.top + (r.height || 22) + 6;
        if (top + h > window.innerHeight - 90) top = Math.max(8, r.top - h - 6);
        menu.style.top = top + 'px';
        menu.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + 'px';
        icons();
    }
    function closePopup() {
        if (!pop.kind) return;
        pop.kind = null; pop.index = 0;
        $('slash-menu').classList.add('hidden');
    }
    function choosePopup(i) {
        const it = pop.items[i];
        if (!it) return;
        const kind = pop.kind;
        const c = live.caret();
        const end = c ? c.end : pop.start;
        closePopup();
        if (kind === 'link') return insertSnippet(`[[${it.name}]]¦`, pop.start, end);
        const ta = $('note-body');
        const snippet = it.run();
        if (snippet == null) {
            // The command opened something else: just remove the "/word".
            ta.setRangeText('', pop.start, end, 'end');
            ta.dispatchEvent(new Event('input', { bubbles: true }));
            markDirty();
            return;
        }
        insertSnippet(snippet, pop.start, end);
        if (it.id === 'link') setTimeout(popupTrigger, 30);
    }

    // Selection bar: select text in the editor for quick AI actions (they come back as changes to approve).
    const SEL_ACTIONS = {
        rewrite: 'Rewrite the part I am pointing at so it reads better. Keep the meaning, the facts and the Markdown style.',
        shorten: 'Make the part I am pointing at about half as long, keeping every key fact.',
        fix: 'Fix spelling, grammar and punctuation in the part I am pointing at. Change nothing else.',
        polish: 'Translate the part I am pointing at into Polish. Keep names, @mentions, ⏰ times and Markdown as they are.',
        checklist: 'Turn the part I am pointing at into a Markdown checklist ("- [ ] " items), one item per task. Add @Name to an item when the text says who does it.'
    };
    let selTimer = 0;
    function updateSelBar() {
        clearTimeout(selTimer);
        selTimer = setTimeout(() => {
            const bar = $('sel-bar');
            const ok = live && !isRaw() && state.current && canEdit(state.current) && !aiTyping && document.activeElement === live.el;
            const c = ok ? live.caret() : null;
            const text = c ? $('note-body').value.slice(c.start, c.end) : '';
            if (!c || text.trim().length < 2) { bar.classList.add('hidden'); return; }
            state.selTarget = text;
            const sel = window.getSelection();
            if (!sel.rangeCount) return;
            const r = sel.getRangeAt(0).getBoundingClientRect();
            bar.classList.remove('hidden');
            const coarse = matchMedia('(pointer: coarse)').matches;
            let top = coarse ? r.bottom + 10 : r.top - bar.offsetHeight - 8;
            if (top < 8) top = r.bottom + 10;
            if (top + bar.offsetHeight > window.innerHeight - 80) top = Math.max(8, r.top - bar.offsetHeight - 8);
            bar.style.top = top + 'px';
            bar.style.left = Math.max(8, Math.min(window.innerWidth - bar.offsetWidth - 8, r.left + r.width / 2 - bar.offsetWidth / 2)) + 'px';
        }, 180);
    }
    function selAction(what) {
        const target = state.selTarget;
        $('sel-bar').classList.add('hidden');
        if (!target || !state.current) return;
        if (what === 'comment') { state.commentAnchor = target.slice(0, 300); renderComments(); showModal('comments-modal'); loadComments(); return; }
        if (what === 'ask') return openAsk('ask', { text: target });
        runAi('ask', `${SEL_ACTIONS[what]} Use propose_edits with action "replace" and find "@target".`, { text: target });
    }

    // [[Note links]]: open the note by title.
    function openNoteByTitle(title) {
        const t = String(title || '').trim().toLowerCase();
        const n = state.notes.find((x) => String(x.title).trim().toLowerCase() === t) || state.notes.find((x) => String(x.title).toLowerCase().includes(t));
        if (n) openNote(n.id);
        else toast(`No note called “${title}” yet.`, 'warn');
    }
    async function loadBacklinks() {
        const n = state.current;
        const box = $('backlinks');
        if (!n || !n.id) { box.classList.add('hidden'); return; }
        try {
            const data = await api(`${API}?backlinks=${encodeURIComponent(n.id)}`);
            if (state.current !== n) return;
            const list = data.notes || [];
            box.classList.toggle('hidden', !list.length);
            box.innerHTML = list.length ? `<p class="text-[10px] font-mono uppercase tracking-widest text-gray-400 mb-2">Mentioned in</p><div class="flex flex-wrap gap-2">${list.map((x) => `<button type="button" data-open-note="${escapeHtml(x.id)}" class="min-h-[36px] px-3 rounded-full border border-gray-200 hover:border-black text-xs text-gray-700 flex items-center gap-1.5"><i data-lucide="file-text" class="w-3.5 h-3.5 text-gray-400"></i>${escapeHtml(x.title)}</button>`).join('')}</div>` : '';
            icons();
        } catch (e) { box.classList.add('hidden'); }
    }

    // --- REVISIONS: comments, version history, approval, presenter view, print ---
    function canApprove(n) { return !!n && !!n.id && (isOwner(n) || !!state.user.host); }
    function renderRevisionBits() {
        const n = state.current;
        if (!n) return;
        const ok = !!n.approved;
        $('approved-banner').classList.toggle('hidden', !ok);
        $('approved-banner').classList.toggle('flex', ok);
        if (ok) $('approved-text').textContent = `Approved by ${n.approved.by} · ${new Date(n.approved.at).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}. Editing is locked; ${n.approved.by === state.user.name ? 'you' : n.approved.by} or a host can remove the approval.`;
        $('more-approve-label').textContent = ok ? 'Remove approval' : 'Mark as approved';
        document.querySelector('[data-more="approve"]').classList.toggle('hidden', !canApprove(n));
        const open = (state.comments || []).filter((c) => !c.resolved).length;
        $('comment-dot').textContent = open;
        $('comment-dot').classList.toggle('hidden', !open);
        $('comment-dot').classList.toggle('flex', !!open);
        $('more-comments-label').textContent = open ? `Comments (${open})` : 'Comments';
        markComments();
    }

    async function loadComments() {
        const n = state.current;
        if (!n || !n.id) { state.comments = []; renderRevisionBits(); return; }
        try {
            const data = await api(`${API}?comments=${encodeURIComponent(n.id)}`);
            if (state.current === n) { state.comments = data.comments || []; renderRevisionBits(); if (!$('comments-modal').classList.contains('hidden')) renderComments(); }
        } catch (e) { /* offline: keep what we had */ }
    }

    // Underline the lines open comments are about, in the live editor.
    function markComments() {
        if (!live || !window.CSS || !CSS.highlights || typeof Highlight !== 'function') return;
        const text = $('note-body').value;
        const ranges = [];
        (state.comments || []).filter((c) => !c.resolved && c.anchor).forEach((c) => {
            const at = text.indexOf(c.anchor);
            if (at < 0) return;
            const r = live.range ? live.range(at, at + c.anchor.length) : null;
            if (r) ranges.push(r);
        });
        if (ranges.length) CSS.highlights.set('note-comment', new Highlight(...ranges));
        else CSS.highlights.delete('note-comment');
    }

    function currentLineText() {
        const ta = $('note-body');
        const c = live && !isRaw() ? live.caret() : { start: ta.selectionStart, end: ta.selectionEnd };
        if (!c) return '';
        const text = ta.value;
        if (c.end > c.start) return text.slice(c.start, c.end).trim().slice(0, 300);
        const ls = text.lastIndexOf('\n', c.start - 1) + 1, le = text.indexOf('\n', c.start) === -1 ? text.length : text.indexOf('\n', c.start);
        return text.slice(ls, le).trim().slice(0, 300);
    }

    function openComments() {
        closeMenus();
        state.commentAnchor = currentLineText();
        renderComments();
        showModal('comments-modal');
        loadComments();
    }

    function renderComments() {
        const list = state.comments || [];
        const n = state.current;
        const quote = (a) => (a ? `<p class="text-xs text-gray-500 border-l-2 border-violet-300 pl-2 mb-1.5 line-clamp-2">${escapeHtml(a)}</p>` : '');
        const when = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
        const open = list.filter((c) => !c.resolved), done = list.filter((c) => c.resolved);
        const card = (c) => `
            <div class="rounded-2xl border ${c.resolved ? 'border-gray-100 opacity-60' : 'border-violet-100 bg-violet-50/40'} p-3">
                ${quote(c.anchor)}
                <p class="text-sm text-gray-800 whitespace-pre-wrap">${escapeHtml(c.text)}</p>
                <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400">
                    <span>${escapeHtml(c.by)} · ${escapeHtml(when(c.at))}${c.resolved ? ` · resolved${c.resolvedBy ? ' by ' + escapeHtml(c.resolvedBy) : ''}` : ''}</span>
                    ${!c.resolved && canEdit(n) ? `<button type="button" data-cmt="fix" data-id="${escapeHtml(c.id)}" class="text-violet-700 font-medium hover:underline">AI, fix this</button>` : ''}
                    <button type="button" data-cmt="${c.resolved ? 'reopen' : 'resolve'}" data-id="${escapeHtml(c.id)}" class="text-gray-600 font-medium hover:underline">${c.resolved ? 'Reopen' : 'Resolve'}</button>
                    ${c.by === state.user.name || canApprove(n) ? `<button type="button" data-cmt="delete" data-id="${escapeHtml(c.id)}" class="text-red-600 hover:underline">Delete</button>` : ''}
                </div>
            </div>`;
        $('comments-list').innerHTML = list.length
            ? open.map(card).join('') + (done.length ? `<p class="text-[10px] font-mono uppercase tracking-widest text-gray-400 pt-2">Resolved</p>` + done.map(card).join('') : '')
            : '<p class="text-sm text-gray-400 py-6 text-center">No comments yet. Tap a line in the note, then add a comment about it here.</p>';
        $('comment-anchor').innerHTML = state.commentAnchor ? `<div class="flex items-start gap-2 font-sans"><span class="flex-1 text-xs text-gray-500 border-l-2 border-violet-300 pl-2 line-clamp-2">About: ${escapeHtml(state.commentAnchor)}</span><button type="button" data-cmt="unanchor" class="text-[11px] text-gray-400 hover:text-black">Remove</button></div>` : '';
        $('comment-anchor').classList.toggle('hidden', !state.commentAnchor);
        icons();
    }

    async function sendComment() {
        const n = state.current;
        const text = $('comment-text').value.trim();
        if (!n || !n.id || !text) return;
        $('comment-send').disabled = true;
        try {
            const data = await api(API, { method: 'POST', body: { action: 'comment', id: n.id, text, anchor: state.commentAnchor || '' } });
            state.comments = data.comments || [];
            $('comment-text').value = '';
            state.commentAnchor = '';
            renderComments();
            renderRevisionBits();
        } catch (e) { toast(e.message, 'error'); }
        $('comment-send').disabled = false;
    }

    async function commentAction(btn) {
        const n = state.current;
        const what = btn.dataset.cmt;
        if (what === 'unanchor') { state.commentAnchor = ''; return renderComments(); }
        const c = (state.comments || []).find((x) => x.id === btn.dataset.id);
        if (!c || !n) return;
        if (what === 'fix') {
            hideModal('comments-modal');
            const target = c.anchor && $('note-body').value.includes(c.anchor) ? { text: c.anchor } : null;
            state.fixingComment = c.id;
            return runAi('ask', `${c.by} left this comment${c.anchor ? ' about the part I am pointing at' : ''}: “${c.text}”. Change the note to address it with propose_edits (small, targeted edits).`, target);
        }
        try {
            const data = await api(API, { method: 'PUT', body: { id: n.id, action: what === 'delete' ? 'comment-delete' : 'comment-resolve', commentId: c.id, resolved: what === 'resolve' } });
            state.comments = data.comments || [];
            renderComments();
            renderRevisionBits();
        } catch (e) { toast(e.message, 'error'); }
    }

    // Version history
    function lineDiff(a, b) {
        const A = a.split('\n'), B = b.split('\n');
        if (A.length * B.length > 4e6) return B.map((l) => ({ t: '=', l }));
        const dp = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
        for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        const out = [];
        let i = 0, j = 0;
        while (i < A.length && j < B.length) {
            if (A[i] === B[j]) { out.push({ t: '=', l: A[i] }); i++; j++; }
            else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ t: '-', l: A[i++] });
            else out.push({ t: '+', l: B[j++] });
        }
        while (i < A.length) out.push({ t: '-', l: A[i++] });
        while (j < B.length) out.push({ t: '+', l: B[j++] });
        return out;
    }

    async function openHistory() {
        closeMenus();
        const n = state.current;
        if (!n || !n.id) return toast('Save the note first.', 'warn');
        state.history = { list: null, pick: null, version: null, show: 'changes' };
        renderHistory();
        showModal('history-modal');
        try {
            const data = await api(`${API}?versions=${encodeURIComponent(n.id)}`);
            state.history.list = data.versions || [];
            renderHistory();
            if (state.history.list[1]) pickVersion(state.history.list[1].key);
            else if (state.history.list[0]) pickVersion(state.history.list[0].key);
        } catch (e) {
            state.history.list = [];
            state.history.error = e.message;
            renderHistory();
        }
    }

    async function pickVersion(key) {
        const n = state.current;
        state.history.pick = key;
        state.history.version = null;
        renderHistory();
        try {
            const data = await api(`${API}?version=${encodeURIComponent(n.id)}&key=${encodeURIComponent(key)}`);
            if (state.history && state.history.pick === key) { state.history.version = data.version; renderHistory(); }
        } catch (e) { toast(e.message, 'error'); }
    }

    function renderHistory() {
        const h = state.history;
        if (!h) return;
        const via = { ai: ['sparkles', 'AI edit'], restore: ['rotate-ccw', 'Restored'], tick: ['check', 'Ticked items'], create: ['file-plus', 'Created'], approve: ['badge-check', 'Approval'], edit: ['pencil', 'Edited'] };
        $('history-list').innerHTML = !h.list ? '<div class="p-4 text-sm text-gray-400">Loading…</div>' : !h.list.length ? `<div class="p-4 text-sm text-gray-400">${escapeHtml(h.error || 'No saved versions yet. Versions are kept from now on, every time the note is saved.')}</div>` :
            h.list.map((v, i) => {
                const [ic, label] = via[v.via] || via.edit;
                return `<button type="button" data-version="${escapeHtml(v.key)}" class="w-full text-left px-3 py-2.5 rounded-xl ${h.pick === v.key ? 'bg-gray-100' : 'hover:bg-gray-50'}">
                    <span class="flex items-center gap-2 text-sm text-black"><i data-lucide="${ic}" class="w-3.5 h-3.5 ${v.via === 'ai' ? 'text-violet-600' : 'text-gray-400'}"></i>${escapeHtml(new Date(v.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}${i === 0 ? ' <span class="text-[10px] text-emerald-600 font-medium">current</span>' : ''}</span>
                    <span class="block text-[11px] text-gray-400 pl-5">${escapeHtml(label)} by ${escapeHtml(v.by)}</span></button>`;
            }).join('');
        const view = $('history-view');
        const actions = $('history-actions');
        if (!h.version) {
            view.innerHTML = h.pick ? '<div class="py-10 flex justify-center"><i data-lucide="loader-circle" class="w-5 h-5 spin"></i></div>' : '';
            actions.innerHTML = '';
            icons();
            return;
        }
        const tabs = `<div class="inline-flex bg-gray-50 border border-gray-100 rounded-full p-1 mb-4 text-xs font-medium">${['changes', 'page'].map((t) => `<button type="button" data-hist-show="${t}" class="min-h-[34px] px-3 rounded-full ${h.show === t ? 'bg-white shadow-sm text-black' : 'text-gray-500'}">${t === 'changes' ? 'Changes from now' : 'How it looked'}</button>`).join('')}</div>`;
        if (h.show === 'page') {
            view.innerHTML = tabs + `<h2 class="font-serif text-2xl mb-3">${escapeHtml(h.version.title)}</h2><div id="history-page" class="md-preview"></div>`;
            setMarkdownHtml($('history-page'), h.version.markdown);
        } else {
            const diff = lineDiff($('note-body').value, h.version.markdown);
            const changed = diff.filter((d) => d.t !== '=').length;
            view.innerHTML = tabs + (changed ? `<p class="text-xs text-gray-500 mb-3"><span class="diff-line diff-add">green</span> is in this version but not now; <span class="diff-line diff-del">red</span> is in the note now but not in this version.</p>` +
                diff.map((d) => (d.t === '=' ? (d.l.trim() ? `<div class="diff-line text-gray-400">${escapeHtml(d.l)}</div>` : '') : `<div class="diff-line ${d.t === '+' ? 'diff-add' : 'diff-del'}">${escapeHtml(d.l) || '&nbsp;'}</div>`)).join('')
                : '<p class="text-sm text-gray-500">This version is the same as the note now.</p>');
        }
        const can = canEdit(state.current);
        actions.innerHTML = `<button type="button" data-close="history-modal" class="min-h-[44px] px-5 rounded-xl text-xs font-medium text-gray-500 hover:bg-gray-50">Close</button>` +
            (can ? `<button type="button" data-hist-restore class="min-h-[44px] px-5 rounded-xl bg-black text-white text-xs font-medium flex items-center gap-2"><i data-lucide="rotate-ccw" class="w-4 h-4"></i> Restore this version</button>` : '');
        icons();
    }

    function restoreVersion() {
        const v = state.history && state.history.version;
        if (!v || !canEdit(state.current)) return;
        hideModal('history-modal');
        const ta = $('note-body');
        if (live && !isRaw()) live.remember();
        ta.setRangeText(v.markdown, 0, ta.value.length, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        if (v.title && v.title !== $('note-title').value) { $('note-title').value = v.title; $('note-title').dispatchEvent(new Event('input', { bubbles: true })); }
        state.nextVia = 'restore';
        markDirty();
        renderPreview();
        scheduleSave(0);
        toast('Version restored · the newer one is still in the history');
    }

    async function toggleApproval() {
        closeMenus();
        const n = state.current;
        if (!canApprove(n)) return;
        await saveNow({ force: true });
        try {
            const data = await api(API, { method: 'PUT', body: { id: n.id, approve: !n.approved } });
            n.approved = data.note.approved || null;
            n.lockEdit = !!data.note.lockEdit;
            n.etag = data.etag;
            upsertSummary(data.note);
            renderEditor();
            toast(n.approved ? 'Approved · editing is locked' : 'Approval removed');
        } catch (e) { toast(e.message, 'error'); }
    }

    // Presenter view: big, clean text for a phone or TV; keeps the screen on.
    let wakeLock = null;
    async function openPresenter() {
        closeMenus();
        const n = state.current;
        if (!n) return;
        $('pv-title').textContent = $('note-title').value || 'Untitled note';
        setMarkdownHtml($('pv-body'), $('note-body').value);
        const p = $('presenter');
        let size = 26;
        try { size = Number(localStorage.getItem('chowaniec_pv_size')) || 26; p.classList.toggle('dark', localStorage.getItem('chowaniec_pv_dark') === '1'); } catch (e) { /* ignore */ }
        p.style.setProperty('--pv-size', size + 'px');
        p.classList.remove('hidden');
        p.classList.add('flex');
        document.body.classList.add('presenting');
        icons();
        try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* not allowed */ }
    }
    function closePresenter() {
        const p = $('presenter');
        p.classList.add('hidden');
        p.classList.remove('flex');
        document.body.classList.remove('presenting');
        try { if (wakeLock) wakeLock.release(); } catch (e) { /* ignore */ }
        wakeLock = null;
    }
    function presenterAction(what) {
        const p = $('presenter');
        let size = parseInt(getComputedStyle(p).getPropertyValue('--pv-size'), 10) || 26;
        if (what === 'bigger') size = Math.min(56, size + 3);
        if (what === 'smaller') size = Math.max(16, size - 3);
        if (what === 'theme') p.classList.toggle('dark');
        if (what === 'close') return closePresenter();
        p.style.setProperty('--pv-size', size + 'px');
        try { localStorage.setItem('chowaniec_pv_size', String(size)); localStorage.setItem('chowaniec_pv_dark', p.classList.contains('dark') ? '1' : '0'); } catch (e) { /* ignore */ }
    }

    function printNote() {
        closeMenus();
        const n = state.current;
        if (!n) return;
        const root = $('print-root');
        root.innerHTML = `<h1 class="print-title"></h1><p class="print-meta"></p><div id="print-body"></div>`;
        root.querySelector('.print-title').textContent = $('note-title').value || 'Untitled note';
        root.querySelector('.print-meta').textContent = `${n.owner ? 'By ' + n.owner + ' · ' : ''}${new Date().toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' })}${n.approved ? ` · Approved by ${n.approved.by}` : ''}`;
        setMarkdownHtml(root.querySelector('#print-body'), $('note-body').value);
        document.body.classList.add('printing');
        const done = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); };
        window.addEventListener('afterprint', done);
        setTimeout(() => { window.print(); setTimeout(done, 1000); }, 350);   // a moment for diagrams to draw
    }

    // --- REMINDERS ---
    function openRemind(existing) {
        const ta = $('note-body');
        const c = existing ? { start: existing.start, end: existing.end } : live && !isRaw() ? live.caret() : { start: ta.selectionStart, end: ta.selectionEnd };
        const text = $('note-body').value;
        const at = c ? c.end : text.length;
        state.remind = { at, who: [state.user.name] };
        if (existing) {
            // Change a reminder that's already there: fill the form from its line.
            const line = existing.text;
            const w = line.match(/⏰\s*(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2})/);
            const people = window.chowaniecPeople ? window.chowaniecPeople() : [];
            const tags = [...line.matchAll(/@([\p{L}][\p{L}\p{N}_-]*)/gu)].map((m) => m[1].toLowerCase());
            const alias = { vicky: 'Victoria', gabe: 'Gabriel', lily: 'Liliana', mimi: 'Amelia', emilka: 'Emilia', pawlik: 'Emilia' };
            state.remind.who = people.filter((p) => tags.includes(p.toLowerCase()) || tags.some((t) => alias[t] === p));
            if (!state.remind.who.length) state.remind.who = [state.user.name];
            state.remind.replaceLine = [existing.start, existing.end];
            state.remind.keepBox = (line.match(/^\s*[-*+]\s+\[([ xX])\]/) || [])[1] || ' ';
            $('remind-what').value = line.replace(/^\s*[-*+]\s+(\[[ xX]\]\s+)?/, '').replace(/⏰\s*\S+\s+\S+/, '').replace(/@[\p{L}][\p{L}\p{N}_-]*\s*/gu, '').trim();
            $('remind-date').value = w ? w[1] : '';
            $('remind-time').value = w ? w[2].padStart(5, '0') : '';
            $('remind-error').classList.add('hidden');
            renderRemindWho();
            showModal('remind-modal');
            return;
        }
        // Prefill "what" with the current line's text, if it's a plain item without a time yet.
        const ls = text.lastIndexOf('\n', at - 1) + 1, le = text.indexOf('\n', at) === -1 ? text.length : text.indexOf('\n', at);
        const line = text.slice(ls, le);
        state.remind.replaceLine = !line.includes('⏰') && /^\s*[-*+]\s+(\[[ xX]\]\s+)?\S/.test(line) ? [ls, le] : null;
        $('remind-what').value = state.remind.replaceLine ? line.replace(/^\s*[-*+]\s+(\[[ xX]\]\s+)?/, '') : '';
        const d = new Date(Date.now() + 3600000);
        $('remind-date').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        $('remind-time').value = `${String(d.getHours()).padStart(2, '0')}:00`;
        $('remind-error').classList.add('hidden');
        renderRemindWho();
        showModal('remind-modal');
        setTimeout(() => $('remind-what').focus(), 50);
    }
    function renderRemindWho() {
        const all = window.chowaniecPeople ? window.chowaniecPeople() : [state.user.name];
        $('remind-who').innerHTML = all.map((name) => {
            const on = state.remind.who.includes(name);
            return `<button type="button" data-remind-person="${escapeHtml(name)}" aria-pressed="${on}" class="min-h-[40px] px-4 rounded-full border text-xs font-medium font-sans ${on ? 'bg-black text-white border-black' : 'bg-white text-gray-600 border-gray-200 hover:border-black'}">${escapeHtml(name === state.user.name ? name + ' (me)' : name)}</button>`;
        }).join('');
    }
    function submitRemind() {
        const r = state.remind;
        const what = $('remind-what').value.replace(/\s+/g, ' ').trim();
        const date = $('remind-date').value, time = $('remind-time').value;
        const err = (m) => { $('remind-error').textContent = m; $('remind-error').classList.remove('hidden'); };
        if (!what) return err('Say what the reminder is for.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return err('Pick a day and a time.');
        if (!r.who.length) return err('Pick at least one person.');
        const line = `- [${r.keepBox || ' '}] ${r.who.map((n) => '@' + n.split(' ')[0]).join(' ')} ${what} ⏰ ${date} ${time}`;
        hideModal('remind-modal');
        const ta = $('note-body');
        const text = ta.value;
        let start, end, insert;
        if (r.replaceLine) { [start, end] = r.replaceLine; insert = line; }
        else {
            const le = text.indexOf('\n', r.at) === -1 ? text.length : text.indexOf('\n', r.at);
            const lineText = text.slice(text.lastIndexOf('\n', r.at - 1) + 1, le);
            start = end = le;
            insert = (text.length ? (lineText.trim() ? '\n' : '') : '') + line;
            if (!lineText.trim() && text.length) { start = text.lastIndexOf('\n', r.at - 1) + 1; end = le; }
        }
        if (live && !isRaw()) live.remember();
        ta.setRangeText(insert, start, end, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        if (live && !isRaw()) live.focusAt(start + insert.length);
        markDirty();
        renderPreview();
        toast(`Reminder added for ${r.who.join(', ')}`);
    }

    // --- AI EDITING: plan each change against the current text, then type it in with a visible AI cursor ---
    function clipText(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

    function findRanges(hay, needle) {
        const out = [];
        if (!needle) return out;
        for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + 1)) out.push([i, i + needle.length]);
        if (out.length) return out;
        const words = needle.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        if (!words.length) return out;
        const re = new RegExp(words.join('\\s+'), 'g');
        let m;
        while ((m = re.exec(hay))) { out.push([m.index, m.index + m[0].length]); if (!m[0].length) re.lastIndex++; }
        return out;
    }

    const isListLine = (l) => /^\s*([-*+]|\d+[.)])\s/.test(l || '');
    const isBlocky = (t) => /^(#|\||```|~~~|>)/.test(t.trimStart()) || /\n\s*\n/.test(t) || /\n\|/.test(t);

    // The block (table / fenced code) that contains `pos`, so new text never lands inside one.
    function blockAround(text, pos) {
        if (!window.NotesLiveEditor) return null;
        const it = window.NotesLiveEditor.parse(text).find((x) => x.kind === 'block' && pos >= x.start && pos <= x.start + x.lines.join('\n').length);
        return it ? [it.start, it.start + it.lines.join('\n').length] : null;
    }

    function planEdit(text, e, target) {
        const find = e.find === '@target' ? target : e.find;
        const add = String(e.text || '').replace(/^\n+|\s+$/g, '');
        const r = find ? findRanges(text, find)[0] : null;
        switch (e.action) {
            case 'replace': return r ? { start: r[0], end: r[1], text: String(e.text || '') } : null;
            case 'delete': {
                if (!r) return null;
                let [s, en] = r;
                const lineStart = text.lastIndexOf('\n', s - 1) + 1;
                const lineEnd = text.indexOf('\n', en) === -1 ? text.length : text.indexOf('\n', en);
                if (s === lineStart && en === lineEnd) { en = Math.min(text.length, en + 1); if (text[en] === '\n' && (s === 0 || text[s - 1] === '\n')) en++; }
                return { start: s, end: en, text: '' };
            }
            case 'insert_after': {
                if (!r) return null;
                let pos = text.indexOf('\n', r[1] - (text[r[1] - 1] === '\n' ? 1 : 0));
                if (pos === -1) pos = text.length;
                const blk = blockAround(text, pos);
                if (blk) pos = blk[1];
                const lineStart = text.lastIndexOf('\n', pos - 1) + 1;
                const anchorLine = text.slice(lineStart, pos);
                const tight = isListLine(anchorLine) && isListLine(add.split('\n')[0]) && !isBlocky(add);
                const sep = tight ? '\n' : '\n\n';
                const rest = text.slice(pos);
                const tail = !tight && rest.startsWith('\n') && rest[1] !== undefined && rest[1] !== '\n' ? '\n' : '';
                return { start: pos, end: pos, text: sep + add + tail };
            }
            case 'insert_before': {
                if (!r) return null;
                let pos = text.lastIndexOf('\n', r[0] - 1) + 1;
                const blk = blockAround(text, pos);
                if (blk) pos = blk[0];
                const lineEnd = text.indexOf('\n', pos) === -1 ? text.length : text.indexOf('\n', pos);
                const tight = isListLine(text.slice(pos, lineEnd)) && isListLine(add.split('\n')[0]) && !isBlocky(add);
                const lead = !tight && pos > 1 && text[pos - 2] !== '\n' ? '\n' : '';
                return { start: pos, end: pos, text: lead + add + (tight ? '\n' : '\n\n') };
            }
            case 'append': {
                const end = text.replace(/\s+$/, '').length;
                return { start: end, end: text.length, text: (end ? '\n\n' : '') + add + '\n' };
            }
            case 'prepend': return { start: 0, end: 0, text: add + '\n\n' };
            default: return null;
        }
    }

    // Splits new text into pieces typed letter by letter, and whole blocks (tables, diagrams) dropped in at once.
    function typingPieces(text) {
        const out = [];
        const re = /(^|\n)((```|~~~)[^\n]*\n[\s\S]*?\n\3[^\n]*|(?:\|[^\n]*(?:\n|$)){2,})/g;
        let last = 0, m;
        while ((m = re.exec(text))) {
            const at = m.index + m[1].length;
            if (at > last) out.push({ type: 'type', text: text.slice(last, at) });
            out.push({ type: 'block', text: m[2] });
            last = at + m[2].length;
        }
        if (last < text.length) out.push({ type: 'type', text: text.slice(last) });
        return out;
    }

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let aiTyping = null;

    function aiCursorAt(pos) {
        if (!live || isRaw()) return;
        let cur = $('ai-cursor');
        if (!cur) {
            cur = document.createElement('div');
            cur.id = 'ai-cursor';
            cur.innerHTML = '<i></i><span>AI</span>';
            $('live-host').appendChild(cur);
        }
        const r = live.rectAt(pos);
        if (!r) return;
        const host = $('live-host').getBoundingClientRect();
        cur.style.transform = `translate(${Math.round(r.left - host.left)}px, ${Math.round(r.top - host.top)}px)`;
        cur.style.height = Math.round(r.height || 22) + 'px';
        cur.classList.add('on');
        const vh = window.innerHeight;
        if (r.top < 90 || r.top > vh - 140) window.scrollBy({ top: r.top - vh / 2, behavior: 'smooth' });
    }

    async function applyAiEdits() {
        const ai = state.ai;
        if (!ai || !ai.edits || state.current !== ai.noteRef || !canEdit(state.current) || aiTyping) return;
        const chosen = ai.edits.filter((e) => e.on);
        const target = ai.target;
        closeAi();
        if (!chosen.length) return;
        if (state.view === 'preview') { state.view = 'edit'; applyView(); }
        const ta = $('note-body');
        const useLive = live && !isRaw();
        const run = { stop: false };
        aiTyping = run;
        $('ai-typing').classList.remove('hidden');
        $('ai-typing').classList.add('flex');
        if (useLive) { live.remember(); live.setLocked(true); }
        state.nextVia = 'ai';
        const getText = () => (useLive ? live.text() : ta.value);
        const splice = (s, e, t) => {
            if (useLive) live.splice(s, e, t);
            else { ta.setRangeText(t, s, e, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })); }
        };
        let done = 0, skipped = 0, endAt = null;
        try {
            for (const e of chosen) {
                const plan = planEdit(getText(), e, target);
                if (!plan) { skipped++; continue; }
                aiCursorAt(plan.start);
                if (!run.stop) await sleep(350);
                if (plan.end > plan.start) {
                    if (useLive) live.highlight(plan.start, plan.end);
                    if (!run.stop) await sleep(550);
                    if (useLive) live.highlight(null);
                    splice(plan.start, plan.end, '');
                }
                let pos = plan.start;
                const pieces = typingPieces(plan.text);
                const typed = pieces.filter((p) => p.type === 'type').reduce((a, p) => a + p.text.length, 0);
                const ms = Math.min(3000, Math.max(250, typed * 22));
                const perTick = Math.max(1, Math.ceil(typed / (ms / 24)));
                for (const p of pieces) {
                    if (p.type === 'block' || run.stop) {
                        splice(pos, pos, p.text);
                        pos += p.text.length;
                        aiCursorAt(pos);
                        if (!run.stop && p.type === 'block') await sleep(300);
                        continue;
                    }
                    for (let i = 0; i < p.text.length; i += perTick) {
                        const bit = run.stop ? p.text.slice(i) : p.text.slice(i, i + perTick);
                        splice(pos, pos, bit);
                        pos += bit.length;
                        aiCursorAt(pos);
                        if (run.stop) break;
                        await sleep(24);
                    }
                }
                done++;
                endAt = pos;
            }
        } finally {
            if (useLive) { live.highlight(null); live.setLocked(false); }
            if (useLive && endAt != null && isDesktop()) live.focusAt(endAt);   // so Ctrl+Z can undo it right away
            const cur = $('ai-cursor');
            if (cur) cur.classList.remove('on');
            if (state.fixingComment && done) {
                // The AI addressed a comment: mark it resolved.
                const cid = state.fixingComment;
                state.fixingComment = null;
                api(API, { method: 'PUT', body: { id: state.current.id, action: 'comment-resolve', commentId: cid, resolved: true } })
                    .then((d) => { state.comments = d.comments || []; renderRevisionBits(); }).catch(() => {});
            }
            $('ai-typing').classList.add('hidden');
            $('ai-typing').classList.remove('flex');
            aiTyping = null;
            markDirty();
            renderPreview();
            scheduleSave(0);
        }
        toast(skipped ? `AI made ${done} change${done === 1 ? '' : 's'} · ${skipped} couldn't find their spot` : `AI made ${done} change${done === 1 ? '' : 's'} · Ctrl+Z undoes it`);
    }

    function closeAi() {
        if (state.ai && state.ai.controller) state.ai.controller.abort();
        state.ai = null;
        setAiBusy(false);
        hideModal('ai-modal');
    }

    function setBody(markdown) {
        const ta = $('note-body');
        ta.focus();
        ta.select();
        let ok = false;
        try { ok = document.execCommand('insertText', false, markdown); } catch (e) { ok = false; }
        if (!ok || ta.value !== markdown) ta.value = markdown;
        markDirty();
        renderPreview();
    }

    function applyAi(how) {
        const ai = state.ai;
        if (!ai || ai.status !== 'done' || state.current !== ai.noteRef || !canEdit(state.current)) return;
        const result = ai.markdown.trim();
        if (how === 'replace') {
            setBody(result + '\n');
            toast('Note replaced');
        } else {
            let block = result;
            const heading = ai.mode === 'summarize' ? '## Summary' : ai.mode === 'action_items' ? '## Action Items' : '';
            if (heading && !/^#{1,6}\s/.test(block)) block = heading + '\n\n' + block;
            const current = $('note-body').value.replace(/\s+$/, '');
            setBody((current ? current + '\n\n' : '') + block + '\n');
            toast('Added to the end of the note');
        }
        closeAi();
        scheduleSave(0);
        if (!isDesktop() && state.view === 'edit') $('note-body').blur();
    }

    // --- EVENTS ---
    function bindEvents() {
        $('btn-new').addEventListener('click', newNote);
        $('btn-refresh').addEventListener('click', () => loadList());
        $('btn-back').addEventListener('click', async () => {
            if (state.liveLock) {
                toast('Stop Live Notes before leaving this note.');
                return;
            }
            if (state.dirty || state.saving) {
                clearTimeout(state.saveTimer);
                saveNow();
            }
            closeToList();
            setUrlId(null);
        });
        $('btn-delete').addEventListener('click', deleteNote);
        $('btn-signin').addEventListener('click', signInAgain);
        $('save-status').addEventListener('click', () => {
            if (state.saveError || state.dirty) {
                state.saveError = '';
                state.dirty = true;
                saveNow({ force: true });
            }
        });

        $('search').addEventListener('input', (e) => {
            state.search = e.target.value;
            renderList();
        });

        $('filter-chips').addEventListener('click', (e) => {
            const chip = e.target.closest('[data-filter]');
            if (!chip) return;
            state.filter = chip.dataset.filter;
            if (state.filter === 'tasks') loadMyTasks();
            renderList();
        });

        $('notes-list').addEventListener('click', (e) => {
            const tick = e.target.closest('[data-tick]');
            if (tick) return tickMyTask(tick);
            const openIt = e.target.closest('[data-open-note]');
            if (openIt) return openNote(openIt.dataset.openNote);
            if (e.target.closest('[data-ask-notes]')) return askNotes(state.search.trim());
            const item = e.target.closest('.note-item');
            if (item) openNote(item.dataset.id);
        });

        $('note-title').addEventListener('input', markDirty);
        $('note-body').addEventListener('input', () => {
            markDirty();
            schedulePreview();
        });
        $('note-title').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                writer().focus();
            }
        });
        $('note-body').addEventListener('keydown', (e) => {
            const mod = e.ctrlKey || e.metaKey;
            if (mod && !e.shiftKey && !e.altKey && (e.key === 'b' || e.key === 'B')) { e.preventDefault(); applyFormat('bold'); }
            else if (mod && !e.shiftKey && !e.altKey && (e.key === 'i' || e.key === 'I')) { e.preventDefault(); applyFormat('italic'); }
            else if (e.key === 'Tab' && !mod && !e.altKey && !e.shiftKey && !$('note-body').readOnly) {
                e.preventDefault();
                const ta = $('note-body');
                const s = ta.selectionStart;
                replaceRange(ta, s, ta.selectionEnd, '  ', s + 2, s + 2);
            }
        });

        $('ai-body').addEventListener('change', (e) => {
            const box = e.target.closest('[data-edit]');
            if (!box || !state.ai || !state.ai.edits) return;
            state.ai.edits[Number(box.dataset.edit)].on = box.checked;
            const n = state.ai.edits.filter((x) => x.on).length;
            const btn = document.querySelector('[data-action="ai-apply-edits"]');
            if (btn) { btn.disabled = !n; btn.lastChild.textContent = n ? `Apply ${n === 1 ? 'change' : n + ' changes'}` : 'Nothing to apply'; }
        });

        $('remind-submit').addEventListener('click', submitRemind);
        $('chat-rooms').addEventListener('click', (e) => { const b = e.target.closest('[data-room]'); if (b) sendToChat(b.dataset.room, b); });
        $('tpl-list').addEventListener('click', (e) => { const b = e.target.closest('[data-tpl]'); if (b) useTemplate(b.dataset.tpl); });
        $('btn-template').addEventListener('click', () => openTemplates(true));
        $('slash-menu').addEventListener('mousedown', (e) => { e.preventDefault(); const b = e.target.closest('[data-pop]'); if (b) choosePopup(Number(b.dataset.pop)); });
        $('sel-bar').addEventListener('mousedown', (e) => { e.preventDefault(); const b = e.target.closest('[data-sel]'); if (b) selAction(b.dataset.sel); });
        $('backlinks').addEventListener('click', (e) => { const b = e.target.closest('[data-open-note]'); if (b) openNote(b.dataset.openNote); });
        if (live) {
            live.el.addEventListener('input', () => setTimeout(popupTrigger, 0));
            live.el.addEventListener('blur', () => setTimeout(() => { closePopup(); if (!document.activeElement || !document.activeElement.closest('#sel-bar')) $('sel-bar').classList.add('hidden'); }, 150));
            // Tap a [[note link]] to open that note.
            live.el.addEventListener('mousedown', (e) => {
                const a = e.target.closest('.lv-notelink');
                if (!a) return;
                e.preventDefault();
                openNoteByTitle(a.dataset.title);
            });
        }
        document.addEventListener('selectionchange', updateSelBar);
        document.addEventListener('keydown', (e) => {
            if (!pop.kind) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); pop.index = (pop.index + (e.key === 'ArrowDown' ? 1 : -1) + pop.items.length) % pop.items.length; openPopup(pop.kind, pop.start, pop.query); }
            else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); choosePopup(pop.index); }
            else if (e.key === 'Escape') { e.preventDefault(); closePopup(); }
        }, true);
        $('preview-box').addEventListener('click', (e) => { const a = e.target.closest('.note-link'); if (a) { e.preventDefault(); openNoteByTitle(a.dataset.title); } });
        $('pick-list').addEventListener('click', (e) => {
            const b = e.target.closest('[data-pick]');
            if (!b) return;
            hideModal('pick-modal');
            runAi('ask', `Read the meeting note “${b.dataset.title}” (id ${b.dataset.pick}) with read_note. Find every piece of feedback, request, correction or decision in that meeting that is about THIS note (its topic, its plan, its details), and propose edits to this note for each of them with propose_edits. If nothing in the meeting is about this note, say so in one line.`);
        });
        $('remind-who').addEventListener('click', (e) => {
            const b = e.target.closest('[data-remind-person]');
            if (!b || !state.remind) return;
            const name = b.dataset.remindPerson;
            state.remind.who = state.remind.who.includes(name) ? state.remind.who.filter((n) => n !== name) : [...state.remind.who, name];
            renderRemindWho();
        });
        $('remind-what').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitRemind(); } });

        $('btn-raw').addEventListener('click', () => {
            try { localStorage.setItem(RAW_KEY, isRaw() ? '0' : '1'); } catch (e) { /* storage blocked */ }
            applyRaw();
            if (state.view === 'preview') { state.view = 'edit'; applyView(); }
        });

        document.querySelectorAll('.view-tab').forEach((tab) => {
            tab.addEventListener('click', () => {
                state.view = tab.dataset.view;
                applyView();
            });
        });

        $('md-toolbar').addEventListener('mousedown', (e) => {
            // Keep the textarea selection when clicking toolbar buttons.
            if (e.target.closest('[data-format]')) e.preventDefault();
        });
        $('md-toolbar').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-format]');
            if (btn) applyFormat(btn.dataset.format);
        });

        $('share-control').addEventListener('click', (e) => {
            const person = e.target.closest('[data-person]');
            if (person) { togglePerson(person.dataset.person); return; }
            const btn = e.target.closest('[data-share]');
            if (btn) setVisibility(btn.dataset.share);
        });
        $('share-control').addEventListener('change', (e) => {
            const sw = e.target.closest('[data-lock]');
            if (sw) setLock(sw.dataset.lock, sw.checked);
        });
        $('preview-box').addEventListener('change', (e) => {
            const cb = e.target.closest('input[type="checkbox"][data-task]');
            if (cb) tickItem(Number(cb.dataset.task), cb.checked, cb);
        });
        setInterval(syncOpenNote, 4000);
        setInterval(() => { if (!document.hidden && state.listLoaded) { const keep = state.notes; loadList().catch(() => { state.notes = keep; }); } }, 20000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) syncOpenNote(); });

        $('btn-share').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu('share'); });
        $('btn-ai').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu('ai'); });
        $('btn-more').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu('more'); });
        $('menu-more').addEventListener('click', (e) => {
            const item = e.target.closest('[data-more]');
            if (!item) return;
            const what = item.dataset.more;
            if (what === 'comments') openComments();
            else if (what === 'history') openHistory();
            else if (what === 'approve') toggleApproval();
            else if (what === 'present') openPresenter();
            else if (what === 'print') printNote();
        });
        $('comment-send').addEventListener('click', sendComment);
        $('comments-list').addEventListener('click', (e) => { const b = e.target.closest('[data-cmt]'); if (b) commentAction(b); });
        $('comment-anchor').addEventListener('click', (e) => { const b = e.target.closest('[data-cmt]'); if (b) commentAction(b); });
        $('history-list').addEventListener('click', (e) => { const b = e.target.closest('[data-version]'); if (b) pickVersion(b.dataset.version); });
        $('history-view').addEventListener('click', (e) => { const b = e.target.closest('[data-hist-show]'); if (b && state.history) { state.history.show = b.dataset.histShow; renderHistory(); } });
        $('history-actions').addEventListener('click', (e) => { if (e.target.closest('[data-hist-restore]')) restoreVersion(); });
        $('presenter').addEventListener('click', (e) => { const b = e.target.closest('[data-pv]'); if (b) presenterAction(b.dataset.pv); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('presenter').classList.contains('hidden')) closePresenter(); });
        $('menu-ai').addEventListener('click', (e) => {
            const item = e.target.closest('[data-ai]');
            if (!item) return;
            if (item.dataset.ai === 'ask' || item.dataset.ai === 'diagram') openAsk(item.dataset.ai);
            else if (item.dataset.ai === 'feedback') openFeedbackPicker();
            else if (item.dataset.ai === 'shots') { closeMenus(); runAi('ask', 'Turn the plan in this note into a shot list. Add it with propose_edits right after the plan (or at the end): a "## Shot list" table with columns # | Shot | Who | Where | Props | Minutes (guess sensible minutes), a final **Total** row adding up the minutes, then a "## Props to pack" checklist with every prop from the table. Use only what the note says; leave unknown cells empty.'); }
            else if (item.dataset.ai === 'review') { closeMenus(); runAi('ask', 'Check this note before it is shared with Nicole, a busy adult who reads it quickly on her phone. Do NOT change the note and do not use propose_edits. List what is missing, unclear or wrong: missing dates, times or places; empty sections; tasks without a person; mistakes; anything that contradicts other notes (search them if it helps). Short bullets, most important first. End with one line: **Ready to share** or **Fix these first**.'); }
            else if (item.dataset.ai === 'memory') openMemory();
            else runAi(item.dataset.ai);
        });

        $('ask-submit').addEventListener('click', () => {
            const text = $('ask-instruction').value.trim();
            if (!text) {
                $('ask-instruction').focus();
                toast('Tell the AI what to do', 'error');
                return;
            }
            hideModal('ask-modal');
            runAi(state.askMode === 'diagram' ? 'diagram' : 'ask', text, state.askTarget);
            state.askTarget = null;
        });
        $('ask-instruction').addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('ask-submit').click();
        });

        $('conflict-load').addEventListener('click', () => resolveConflict('theirs'));
        $('conflict-keep').addEventListener('click', () => resolveConflict('mine'));

        document.addEventListener('click', async (e) => {
            const closer = e.target.closest('[data-close]');
            if (closer) { hideModal(closer.dataset.close); return; }
            const actionEl = e.target.closest('[data-action]');
            if (actionEl) {
                const action = actionEl.dataset.action;
                if (action === 'new-note') return newNote();
                if (action === 'reload-list') { state.listError = ''; renderList(); return loadList(); }
                if (action === 'clear-search') {
                    state.search = '';
                    state.filter = 'all';
                    $('search').value = '';
                    return renderList();
                }
                if (action === 'copy-link' || action === 'copy-markdown' || action === 'download' || action === 'send-chat') return shareAction(action);
                if (action === 'ai-discard') return closeAi();
                if (action === 'ai-apply-edits') return applyAiEdits();
                if (action === 'ai-stop') { if (aiTyping) aiTyping.stop = true; return undefined; }
                if (action === 'ai-forget' && state.ai && state.ai.memory) {
                    const facts = state.ai.memory[actionEl.dataset.scope] || [];
                    const fact = facts[Number(actionEl.dataset.index)];
                    if (!fact) return;
                    actionEl.disabled = true;
                    return loadMemory(state.ai, { mode: 'memory_forget', scope: actionEl.dataset.scope, text: fact.text });
                }
                if (action === 'ai-replace') return applyAi('replace');
                if (action === 'ai-insert') return applyAi('insert');
                if (action === 'ai-copy') {
                    const ok = state.ai ? await copyText(state.ai.markdown) : false;
                    return toast(ok ? 'Copied' : 'Could not copy', ok ? undefined : 'error');
                }
            }
            if (!e.target.closest('#menu-share') && !e.target.closest('#menu-ai')) closeMenus();
        });

        // Click on modal backdrop closes the ask dialog.
        $('ask-modal').addEventListener('click', (e) => { if (e.target === $('ask-modal')) hideModal('ask-modal'); });

        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 's' || e.key === 'S')) {
                e.preventDefault();
                if (state.current && canEdit(state.current)) {
                    if (!state.dirty && state.current.id && !state.saveError) toast('All changes saved');
                    else { state.dirty = true; saveNow({ force: true }); }
                }
                return;
            }
            if (e.key === 'Escape') {
                closeMenus();
                if (isModalOpen('ask-modal')) hideModal('ask-modal');
                else if (isModalOpen('ai-modal')) closeAi();
            }
        });

        window.addEventListener('beforeunload', (e) => {
            if (state.dirty || state.saving || state.conflict) {
                e.preventDefault();
                e.returnValue = '';
                return '';
            }
            return undefined;
        });

        window.matchMedia('(min-width: 1024px)').addEventListener('change', () => {
            if (isDesktop()) {
                $('list-pane').classList.remove('hidden');
                $('editor-pane').classList.remove('hidden');
            } else {
                setPane(state.current ? state.pane : 'list');
            }
            applyView();
        });

        // Keep relative times fresh.
        setInterval(() => {
            if (state.listLoaded && !document.hidden) {
                renderList();
                renderMeta();
                icons();
            }
        }, 60000);
    }

    // Open links in rendered Markdown in a new tab.
    function configureSanitizer() {
        if (!window.DOMPurify || configureSanitizer.done) return;
        configureSanitizer.done = true;
        DOMPurify.addHook('afterSanitizeAttributes', (node) => {
            if (node.tagName === 'A' && node.getAttribute('href')) {
                node.setAttribute('target', '_blank');
                node.setAttribute('rel', 'noopener noreferrer');
            }
        });
    }

    function renderUserChip() {
        const chip = $('user-chip');
        if (!state.user) return;
        chip.innerHTML = `<span class="w-6 h-6 rounded-full bg-white border border-gray-200 flex items-center justify-center text-black font-serif text-xs">${escapeHtml(String(state.user.name || '?').charAt(0))}</span><span class="truncate">${escapeHtml(state.user.name)}</span>${state.user.host ? '<span class="text-[9px] uppercase tracking-widest text-gray-400 hidden sm:inline">Host</span>' : ''}`;
        chip.classList.remove('hidden');
        chip.classList.add('flex');
    }

    let started = false;
    async function start() {
        if (started) return;
        state.user = getUser();
        if (!state.user || !state.user.key) {
            showSignInAgain();
            return;
        }
        started = true;
        configureSanitizer();
        setupLive();
        bindEvents();
        renderUserChip();
        renderList();
        showEditorState('empty');
        setPane('list');
        applyView();
        icons();

        const deepId = new URLSearchParams(window.location.search).get('id');
        if (new URLSearchParams(window.location.search).get('filter') === 'tasks') { state.filter = 'tasks'; loadMyTasks(); }
        const askQ = new URLSearchParams(window.location.search).get('ask');
        if (askQ) setTimeout(() => askNotes(askQ.slice(0, 300)), 300);
        // The saved list shows straight away; the network copy replaces it a moment later.
        const savedList = Offline.readList();
        if (savedList) {
            state.notes = savedList.notes;
            state.listLoaded = true;
            Offline.overlayList();
            renderList();
        }
        const listPromise = loadList();
        if (deepId) await openNote(deepId);
        await listPromise;
        Offline.flush();
        window.addEventListener('online', () => { Offline.flush().then(() => loadList()); });
        window.addEventListener('offline', () => toast('You’re offline. Notes you’ve opened can still be read, and edits sync later.', 'offline'));
        setInterval(() => { if (!document.hidden && Object.keys(Offline.outbox()).length) Offline.flush(); }, 15000);
    }

    // Bridge for Live Notes (notes/live.js).
    window.NotesBridge = {
        user: () => state.user,
        current: () => state.current,
        canEditCurrent: () => !!state.current && canEdit(state.current),
        toast,
        newNote,
        // Replaces the note body without moving focus, then auto-saves.
        setBodyQuiet(markdown) {
            const ta = $('note-body');
            ta.value = markdown;
            markDirty();
            renderPreview();
        },
        setLocked(locked) {
            state.liveLock = locked;
            renderEditor();
        },
        saveNow: () => saveNow({ force: true })
    };

    window.returnToHub = function () {
        const isLocal =
            window.location.protocol === 'file:' ||
            window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1';
        window.location.href = isLocal ? '../index.html' : '/';
    };

    window.initializeProtectedContent = function () {
        start();
        icons();
    };

    window.addEventListener('DOMContentLoaded', () => {
        icons();
        if (window.isAppAuthorized && window.isAppAuthorized()) {
            window.initializeProtectedContent();
        }
    });
})();
