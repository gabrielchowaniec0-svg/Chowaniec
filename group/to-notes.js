// Chat -> Notes: "Save to a note" and "Make a task" in a message's menu.
// Save adds the message as a quote (with who said it and when) to a note you pick, or to a new note.
// Make a task adds "- [ ] @Name …" so it shows up in that person's My tasks (and on their Home).
(function () {
    'use strict';
    const API = '/.netlify/functions/notes';
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const me = () => (window.getChowaniecUser ? window.getChowaniecUser() : null) || {};
    let sheet = null, pending = null, notes = null, who = [];

    async function api(url, opts) {
        const u = me();
        const o = opts || {};
        const res = await fetch(url, {
            method: o.method || 'GET', cache: 'no-store', credentials: 'same-origin',
            headers: Object.assign({ 'X-Chowaniec-Key': u.key || '' }, o.body ? { 'Content-Type': 'application/json' } : {}),
            body: o.body ? JSON.stringify(o.body) : undefined
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
        return data;
    }

    function ensureSheet() {
        if (sheet) return sheet;
        sheet = document.createElement('div');
        sheet.id = 'to-notes';
        sheet.className = 'tn-wrap hidden';
        sheet.innerHTML = `<div class="tn-backdrop" data-tn="close"></div>
            <div class="tn-sheet" role="dialog" aria-modal="true" aria-labelledby="tn-title">
                <div class="tn-head"><h2 id="tn-title"></h2><button type="button" class="icon-btn" data-tn="close" aria-label="Close"><i data-lucide="x"></i></button></div>
                <blockquote class="tn-quote" id="tn-quote"></blockquote>
                <div id="tn-who" class="tn-who"></div>
                <p class="tn-label">Add it to</p>
                <div id="tn-list" class="tn-list"></div>
            </div>`;
        document.body.appendChild(sheet);
        const css = document.createElement('style');
        css.textContent = `
            .tn-wrap { position: fixed; inset: 0; z-index: 90; display: flex; align-items: flex-end; justify-content: center; }
            .tn-wrap.hidden { display: none; }
            .tn-backdrop { position: absolute; inset: 0; background: rgba(0,0,0,.4); }
            .tn-sheet { position: relative; width: 100%; max-width: 520px; max-height: 82vh; overflow-y: auto; background: var(--surface, #fff); color: var(--text, #111);
                border-radius: 24px 24px 0 0; padding: 18px 18px calc(18px + env(safe-area-inset-bottom)); box-shadow: 0 -10px 40px rgba(0,0,0,.2); animation: tn-up .22s ease-out; }
            @media (min-width: 640px) { .tn-wrap { align-items: center; } .tn-sheet { border-radius: 24px; } }
            @keyframes tn-up { from { transform: translateY(30px); opacity: 0; } }
            @media (prefers-reduced-motion: reduce) { .tn-sheet { animation: none; } }
            .tn-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
            .tn-head h2 { font-size: 19px; font-weight: 700; margin: 0; }
            .tn-quote { margin: 10px 0 12px; padding: 8px 12px; border-left: 3px solid var(--line-strong, #ddd); font-size: 14px; color: var(--muted, #666); max-height: 6.5em; overflow: hidden; white-space: pre-wrap; }
            .tn-label { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted, #888); margin: 12px 0 6px; font-weight: 600; }
            .tn-list { display: grid; gap: 6px; }
            .tn-item { width: 100%; text-align: left; min-height: 48px; padding: 10px 14px; border-radius: 14px; border: 1px solid var(--line, #eee); background: transparent; color: inherit; font: inherit; display: flex; align-items: center; gap: 10px; cursor: pointer; }
            .tn-item:hover { border-color: var(--text, #111); }
            .tn-item small { display: block; color: var(--muted, #888); font-size: 12px; }
            .tn-item svg { width: 18px; height: 18px; flex: none; opacity: .7; }
            .tn-who { display: flex; flex-wrap: wrap; gap: 6px; }
            .tn-chip { min-height: 38px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line, #ddd); background: transparent; color: inherit; font: inherit; font-size: 13px; cursor: pointer; }
            .tn-chip[aria-pressed="true"] { background: var(--text, #111); color: var(--surface, #fff); border-color: var(--text, #111); }`;
        document.head.appendChild(css);
        sheet.addEventListener('click', onClick);
        return sheet;
    }

    function editable(n) {
        const u = me().name;
        return n.owner === u || (!n.lockEdit && (n.shared || (n.sharedWith || []).includes(u)));
    }

    function render() {
        const kind = pending.kind;
        sheet.querySelector('#tn-title').textContent = kind === 'task' ? 'Make a task' : 'Save to a note';
        sheet.querySelector('#tn-quote').textContent = `${pending.m.user || 'Someone'}: ${pending.m.text || ''}`;
        const people = window.chowaniecPeople ? window.chowaniecPeople() : [me().name];
        const whoBox = sheet.querySelector('#tn-who');
        whoBox.innerHTML = kind === 'task' ? `<p class="tn-label" style="width:100%;margin-top:0">For</p>` + people.map((p) => `<button type="button" class="tn-chip" data-tn="who" data-name="${esc(p)}" aria-pressed="${who.includes(p)}">${esc(p === me().name ? p + ' (me)' : p)}</button>`).join('') : '';
        const list = sheet.querySelector('#tn-list');
        if (!notes) { list.innerHTML = '<p style="color:var(--muted,#888);font-size:14px">Loading notes…</p>'; return; }
        const mine = notes.filter(editable).slice(0, 12);
        list.innerHTML = `<button type="button" class="tn-item" data-tn="new"><i data-lucide="file-plus"></i><span><b>New note</b><small>${kind === 'task' ? 'A new to-do note' : 'Start a note with this message'}</small></span></button>` +
            mine.map((n) => `<button type="button" class="tn-item" data-tn="pick" data-id="${esc(n.id)}"><i data-lucide="file-text"></i><span>${esc(n.title || 'Untitled note')}<small>${esc(n.owner)} · ${esc(new Date(n.updatedAt).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</small></span></button>`).join('');
        if (window.lucide) window.lucide.createIcons();
    }

    function lineFor() {
        const m = pending.m;
        const text = String(m.text || '').trim();
        if (pending.kind === 'task') {
            const tags = who.map((n) => '@' + n.split(' ')[0]).join(' ');
            return `- [ ] ${tags ? tags + ' ' : ''}${text.replace(/\s*\n\s*/g, ' ')}`;
        }
        const when = new Date(m.createdAt || Date.now()).toLocaleDateString([], { month: 'short', day: 'numeric' });
        return text.split('\n').map((l) => '> ' + l).join('\n') + `\n> — ${m.user || 'Someone'}, ${when}, in [chat](/group/?room=${encodeURIComponent(pending.room)})`;
    }

    async function onClick(e) {
        const b = e.target.closest('[data-tn]');
        if (!b) return;
        const what = b.dataset.tn;
        if (what === 'close') return close();
        if (what === 'who') {
            const n = b.dataset.name;
            who = who.includes(n) ? who.filter((x) => x !== n) : [...who, n];
            return render();
        }
        b.disabled = true;
        try {
            let id;
            if (what === 'new') {
                const title = pending.kind === 'task' ? 'To-dos from chat' : `From chat: ${String(pending.m.text || '').split('\n')[0].slice(0, 50)}`;
                const data = await api(API, { method: 'POST', body: { title, markdown: lineFor() + '\n', shared: false } });
                id = data.note.id;
            } else {
                id = b.dataset.id;
                await api(API, { method: 'PUT', body: { id, action: 'append', text: lineFor() } });
            }
            close();
            notify(pending.kind === 'task' ? 'Task added' : 'Saved to the note', id);
        } catch (err) {
            b.disabled = false;
            notify(err.message);
        }
    }

    function notify(text, id) {
        const t = document.createElement('div');
        t.className = 'tn-toast';
        t.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:95;background:#111;color:#fff;padding:10px 16px;border-radius:999px;font-size:14px;box-shadow:0 10px 30px rgba(0,0,0,.25);display:flex;gap:10px;align-items:center';
        t.innerHTML = esc(text) + (id ? ` <a href="/notes/?id=${encodeURIComponent(id)}" style="color:#fff;font-weight:700;text-decoration:underline">Open</a>` : '');
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 4000);
    }

    function close() { if (sheet) sheet.classList.add('hidden'); pending = null; }

    async function open(kind, m, room) {
        if (!m || !m.text) return;
        ensureSheet();
        pending = { kind, m, room };
        who = kind === 'task' ? [me().name] : [];
        sheet.classList.remove('hidden');
        render();
        try {
            const data = await api(API);
            notes = (data.notes || []).slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
        } catch (e) { notes = []; }
        if (pending) render();
    }

    window.GroupToNotes = {
        open,
        menuItems: (m) => (m && m.text && m.kind !== 'system'
            ? `<button type="button" role="menuitem" data-act="to-note" data-id="${esc(m.id)}" class="mi"><i data-lucide="notebook-pen"></i>Save to a note</button>` +
              `<button type="button" role="menuitem" data-act="to-task" data-id="${esc(m.id)}" class="mi"><i data-lucide="list-checks"></i>Make a task</button>`
            : '')
    };
})();
