// Gabriel's account controls. Talks to netlify/functions/admin.mjs.
(function () {
    'use strict';
    const API = '/.netlify/functions/admin';
    const $ = (id) => document.getElementById(id);
    const me = window.getChowaniecUser && window.getChowaniecUser();
    if (!me || me.name !== 'Gabriel' || me.limited) {
        if (location.protocol !== 'file:') location.replace('/');
        return;
    }

    let people = [];
    let now = Date.now();
    const selected = new Set();
    let sendType = 'install';
    const openPanels = new Set();
    let openTargets = {};
    let tripInfoLoaded = false;
    let tripDirty = false;      // unsaved changes in the trip form: the 20-second refresh leaves them alone
    let fastUntil = 0;   // refresh every few seconds for a minute after a remote action, to show the result

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const ICON = {
        phone: '<rect x="5" y="2" width="14" height="20" rx="2.5"/><path d="M12 18h.01"/>',
        laptop: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20"/>',
        chev: '<path d="m9 18 6-6-6-6"/>'
    };
    const SIZES = [['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large'], ['huge', 'Huge']];
    const SIZE_LABEL = Object.fromEntries(SIZES);
    const PROMPT_LABEL = { install: 'Install the app', notifications: 'Turn on notifications', textsize: 'Choose text size', message: 'Message' };

    function toast(text, bad) {
        const t = $('toast');
        t.textContent = text;
        t.className = 'toast' + (bad ? ' bad' : '');
        clearTimeout(toast.timer);
        toast.timer = setTimeout(() => t.classList.add('hidden'), 2600);
    }

    async function api(method, body) {
        const res = await fetch(API, {
            method,
            headers: Object.assign({ 'X-Chowaniec-Key': me.key }, body ? { 'Content-Type': 'application/json' } : {}),
            body: body ? JSON.stringify(body) : undefined,
            cache: 'no-store'
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status}).`);
        return data;
    }

    function ago(ts) {
        if (!ts) return 'never';
        const s = Math.max(0, Math.round((now - ts) / 1000));
        if (s < 90) return 'just now';
        const m = Math.round(s / 60);
        if (m < 60) return `${m} min ago`;
        const h = Math.round(m / 60);
        if (h < 36) return `${h} hr ago`;
        return `${Math.round(h / 24)} days ago`;
    }

    function colorFor(name) {
        let h = 0;
        for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
        return `hsl(${h} 55% 45%)`;
    }

    // One line about where someone is with setup, from their most recent device.
    function setupSummary(p) {
        const d = p.devices[0];
        if (!d) return { text: 'Hasn\u2019t opened the app yet', tone: 'warn' };
        const bits = [];
        bits.push(d.standalone ? 'App installed' : 'Using the browser');
        bits.push(d.push === 'enabled' ? 'notifications on' : d.push === 'denied' ? 'notifications blocked' : 'notifications off');
        const ok = d.standalone && d.push === 'enabled';
        return { text: `${bits.join(', ')} \u00b7 seen ${ago(d.lastSeen)}`, tone: ok ? 'ok' : 'warn' };
    }

    function devicePills(d) {
        const pill = (t, tone) => `<span class="pill ${tone || ''}">${esc(t)}</span>`;
        const push = {
            enabled: pill('Notifications on', 'ok'), denied: pill('Notifications blocked', 'bad'), disabled: pill('Notifications off', 'warn'),
            'needs-install': pill('Needs the app for notifications', 'warn'), 'not-configured': pill('Notifications not set up on server', 'bad')
        }[d.push] || pill('Notifications unavailable', 'warn');
        return [d.standalone ? pill('App installed', 'ok') : pill('In the browser', 'warn'), push, pill(`Text: ${SIZE_LABEL[d.textSize] || 'Normal'}`)].join('');
    }

    // ---------- trip switches ----------
    function renderTrip() {
        const trip = people.filter((p) => p.limited);
        $('trip-card').classList.toggle('hidden', !trip.length);
        if (!trip.length) return;
        const on = trip.filter((p) => p.enabled);
        const names = (list) => list.map((p) => p.name).join(', ');
        const state = $('trip-state');
        state.classList.toggle('on', on.length > 0);
        $('trip-state-t').textContent = on.length === 0 ? 'All switched off' : on.length === trip.length ? 'All switched on' : `${on.length} of ${trip.length} switched on`;
        $('trip-state-s').textContent = on.length === 0
            ? `${names(trip)} can\u2019t sign in and don\u2019t appear on the sign-in page.`
            : on.length === trip.length ? `${names(trip)} can sign in and use the trip chat.` : `Off: ${names(trip.filter((p) => !p.enabled))}.`;
        $('trip-rows').innerHTML = trip.map((p) => `
            <div class="row">
                <span class="avatar" style="width:40px;height:40px;font-size:16px;background:${colorFor(p.name)}" aria-hidden="true">${esc(p.name[0])}</span>
                <div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${p.enabled ? 'On' : 'Off'} \u00b7 ${esc(setupSummary(p).text)}</div></div>
                <label class="switch"><input type="checkbox" role="switch" data-enable="${esc(p.name)}" ${p.enabled ? 'checked' : ''} aria-label="${esc(p.name)}'s account"><span class="track"></span></label>
            </div>`).join('');
    }
    $('trip-rows').addEventListener('change', async (e) => {
        const box = e.target.closest('[data-enable]');
        if (!box) return;
        await act({ action: 'enable', names: [box.dataset.enable], enabled: box.checked }, `${box.dataset.enable} switched ${box.checked ? 'on' : 'off'}`);
    });
    async function setAll(enabled) {
        const trip = people.filter((p) => p.limited).map((p) => p.name);
        if (!enabled && !confirm(`Switch off ${trip.join(', ')}? They'll see "switched off for now" until you turn them back on.`)) return;
        await act({ action: 'enable', names: trip, enabled }, enabled ? 'All trip accounts switched on' : 'All trip accounts switched off');
    }
    $('btn-all-on').onclick = () => setAll(true);
    $('btn-all-off').onclick = () => setAll(false);

    // ---------- send a prompt ----------
    function renderWho() {
        const quick = `<button type="button" class="chip quick" data-quick="trip">All trip accounts</button><button type="button" class="chip quick" data-quick="all">Everyone</button><button type="button" class="chip quick" data-quick="none">Clear</button>`;
        $('send-who').innerHTML = quick + people.map((p) =>
            `<button type="button" class="chip${p.limited && !p.enabled ? ' off' : ''}" data-who="${esc(p.name)}" aria-pressed="${selected.has(p.name)}">${esc(p.name)}</button>`).join('');
    }
    $('send-who').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.quick === 'trip') { selected.clear(); people.filter((p) => p.limited).forEach((p) => selected.add(p.name)); }
        else if (b.dataset.quick === 'all') people.forEach((p) => selected.add(p.name));
        else if (b.dataset.quick === 'none') selected.clear();
        else if (b.dataset.who) { if (selected.has(b.dataset.who)) selected.delete(b.dataset.who); else selected.add(b.dataset.who); }
        renderWho();
    });
    $('send-type').addEventListener('click', (e) => {
        const b = e.target.closest('[data-type]');
        if (!b) return;
        sendType = b.dataset.type;
        $('send-type').querySelectorAll('[data-type]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        $('send-msg-wrap').classList.toggle('hidden', sendType !== 'message');
    });
    $('btn-send').onclick = async () => {
        const names = [...selected];
        if (!names.length) { toast('Pick who to send it to first.', true); return; }
        const text = $('send-msg').value.trim();
        if (sendType === 'message' && !text) { toast('Write the message first.', true); return; }
        const off = names.filter((n) => { const p = people.find((x) => x.name === n); return p && p.limited && !p.enabled; });
        const btn = $('btn-send');
        btn.disabled = true;
        try {
            const r = await api('POST', { action: 'prompt', names, type: sendType, text, push: $('send-push').checked });
            let msg = `Sent to ${names.join(', ')}`;
            if ($('send-push').checked) msg += r.pushed ? ` \u00b7 ${r.pushed} phone notification${r.pushed === 1 ? '' : 's'}` : ' \u00b7 no phones to notify yet';
            if (off.length) msg += `. ${off.join(', ')} will see it once switched on`;
            toast(msg);
            if (sendType === 'message') $('send-msg').value = '';
            await load();
        } catch (e) {
            toast(e.message, true);
        } finally {
            btn.disabled = false;
        }
    };

    // ---------- help from afar ----------
    const TARGET_ORDER = ['trip', 'messages', 'settings', 'notifications', 'install'];
    const LANGS = [['en', 'English'], ['pl', 'Polski']];
    function lastCommand(p, type) { return (p.commands || []).find((c) => c.type === type) || null; }
    function fixStatus(p) {
        const c = lastCommand(p, 'fix');
        if (!c) return '';
        if (c.status === 'pending') return `<p class="status">Sent ${ago(c.createdAt)}. It runs the next time Chowaniec is open on their phone (within a minute if it\u2019s open now).</p>`;
        const r = c.report || {};
        return `<p class="status ok">Done ${ago(c.doneAt)}${r.device ? ` on ${esc(r.device)}` : ''}. Their app reloaded with a fresh copy${r.version ? ` (it had version ${esc(r.version)})` : ''}.</p>`;
    }
    function openStatus(p) {
        const c = lastCommand(p, 'open');
        if (!c) return '';
        if (c.status === 'pending') return `<p class="status">Waiting to open ${esc(c.label)}. It opens the next time Chowaniec is open on their phone.</p>`;
        return `<p class="status ok">Opened ${esc(c.label)} ${ago(c.doneAt)}${c.report && c.report.device ? ` on ${esc(c.report.device)}` : ''}.</p>`;
    }
    function testStatus(p) {
        const t = p.pushTest;
        if (!t) return '';
        if (!t.devices) return `<p class="status bad">Sent ${ago(t.sentAt)}, but no phone has notifications on. Send them the \u201cTurn on notifications\u201d prompt first.</p>`;
        if (t.receivedAt) return `<p class="status ok">Arrived on ${esc(t.device || 'their phone')} ${Math.max(1, Math.round((t.receivedAt - t.sentAt) / 1000))} seconds after you sent it (${ago(t.receivedAt)}). Notifications work.</p>`;
        const waited = now - t.sentAt;
        if (waited > 3 * 60 * 1000) return `<p class="status bad">Sent to ${t.devices} device${t.devices === 1 ? '' : 's'} ${ago(t.sentAt)}, but it hasn\u2019t arrived. Their phone may be off, offline, or blocking notifications (Focus or battery saver).</p>`;
        return `<p class="status">Sent to ${t.devices} device${t.devices === 1 ? '' : 's'} ${ago(t.sentAt)}. Waiting for their phone to confirm\u2026</p>`;
    }
    function helpHtml(p) {
        const lang = (p.remote && p.remote.language && p.remote.language.value) || 'en';
        return `
                    <div class="sub-h">Help from afar</div>
                    <div class="help-row">
                        <div class="t">Fix their app</div>
                        <p class="status">Reloads Chowaniec on their phone with a fresh copy of everything and clears anything stuck. Unsent messages are kept.</p>
                        <div class="actions" style="margin-top:8px"><button type="button" class="btn" data-fix="${esc(p.name)}">Fix ${esc(p.name)}\u2019s app</button></div>
                        ${fixStatus(p)}
                    </div>
                    <div class="help-row">
                        <div class="t">Open a screen on their phone</div>
                        <div class="actions" style="margin-top:8px">${TARGET_ORDER.filter((k) => openTargets[k]).map((k) => `<button type="button" class="btn" data-open="${k}" data-name="${esc(p.name)}">${esc(openTargets[k].label)}</button>`).join('')}</div>
                        <label class="check" style="margin-top:8px"><input type="checkbox" data-openpush="${esc(p.name)}" checked><span>Also send a notification they can tap, in case the app is closed</span></label>
                        ${openStatus(p)}
                    </div>
                    <div class="help-row">
                        <div class="t">Test notifications</div>
                        <p class="status">Sends a test notification and shows you here whether it actually reached their phone.</p>
                        <div class="actions" style="margin-top:8px"><button type="button" class="btn" data-testpush="${esc(p.name)}">Send a test</button></div>
                        ${testStatus(p)}
                    </div>
                    ${p.limited ? `<div class="help-row">
                        <div class="t">Language</div>
                        <div class="seg" role="group" aria-label="${esc(p.name)}'s language" style="margin-top:8px">${LANGS.map(([k, l]) => `<button type="button" data-lang="${k}" data-name="${esc(p.name)}" aria-pressed="${k === lang}">${l}</button>`).join('')}</div>
                        <p class="status">Switches their app\u2019s buttons and menus. Messages stay as people wrote them.</p>
                    </div>` : ''}`;
    }

    // ---------- trip info card ----------
    function renderTripInfo(info) {
        $('tripinfo-card').classList.remove('hidden');
        const form = $('tripinfo-form');
        if (!tripInfoLoaded || (!tripDirty && !form.contains(document.activeElement))) {
            form.querySelectorAll('[data-ti]').forEach((t) => { t.value = (info.sections && info.sections[t.dataset.ti]) || ''; });
            $('ti-start').value = info.start || '';
            $('ti-end').value = info.end || '';
            $('ti-morning').checked = info.morning !== false;
            tripInfoLoaded = true;
        }
        $('tripinfo-when').textContent = info.updatedAt ? `Last saved ${ago(info.updatedAt)}` : 'Not saved yet';
    }
    $('tripinfo-form').addEventListener('input', () => { tripDirty = true; });
    $('tripinfo-form').addEventListener('change', () => { tripDirty = true; });
    $('tripinfo-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const sections = {};
        $('tripinfo-form').querySelectorAll('[data-ti]').forEach((t) => { sections[t.dataset.ti] = t.value; });
        const btn = $('btn-tripinfo');
        btn.disabled = true;
        try {
            await api('POST', { action: 'trip-info', sections, start: $('ti-start').value, end: $('ti-end').value, morning: $('ti-morning').checked });
            toast('Trip info saved. Everyone in the trip chat sees it now.');
            tripInfoLoaded = false;
            tripDirty = false;
            document.activeElement && document.activeElement.blur && document.activeElement.blur();
            await load();
        } catch (err) {
            toast(err.message, true);
        } finally {
            btn.disabled = false;
        }
    });

    // ---------- people ----------
    function renderPeople() {
        $('people').innerHTML = people.map((p) => {
            const sum = setupSummary(p);
            const latest = p.devices[0];
            const curSize = (p.remote && p.remote.textSize && p.remote.textSize.value) || (latest && latest.textSize) || 'normal';
            const msgs = (p.settings && p.settings.notifications && p.settings.notifications.messages) || 'all';
            const devices = p.devices.length ? p.devices.map((d) => `
                <div class="dev">
                    <div class="t">${svg(d.platform === 'desktop' ? ICON.laptop : ICON.phone)}${esc(d.platform === 'ios' ? 'iPhone' : d.platform === 'android' ? 'Android' : 'Computer')} \u00b7 ${esc(d.browser || 'Browser')}</div>
                    <div class="s">Last seen ${ago(d.lastSeen)}${d.page ? ` on ${esc(d.page)}` : ''} \u00b7 first seen ${ago(d.firstSeen)}</div>
                    <div class="pills">${devicePills(d)}</div>
                    <button type="button" class="linkbtn" data-forget="${esc(d.id)}" data-name="${esc(p.name)}">Remove from list</button>
                </div>`).join('') : '<p class="empty">No devices yet. They show up here once this person opens Chowaniec.</p>';
            const prompts = p.prompts.length ? p.prompts.map((x) => `
                <div class="prompt">
                    <div class="grow"><div>${esc(PROMPT_LABEL[x.type] || x.type)}${x.type === 'message' ? `: \u201c${esc(x.text.slice(0, 80))}${x.text.length > 80 ? '\u2026' : ''}\u201d` : ''}</div>
                    <div class="s">Sent ${ago(x.createdAt)}${x.status !== 'pending' ? ` \u00b7 ${x.status === 'done' ? 'done' : 'dismissed'} ${ago(x.doneAt)}` : ''}</div></div>
                    ${x.status === 'pending' ? `<span class="pill warn">Waiting</span><button type="button" class="linkbtn" data-cancel="${esc(x.id)}" data-name="${esc(p.name)}">Cancel</button>`
                        : `<span class="pill ${x.status === 'done' ? 'ok' : ''}">${x.status === 'done' ? 'Done' : 'Dismissed'}</span>`}
                </div>`).join('') : '<p class="empty">No prompts sent yet.</p>';
            return `
            <details class="card person" data-person="${esc(p.name)}" ${openPanels.has(p.name) ? 'open' : ''}>
                <summary>
                    <span class="avatar" style="background:${colorFor(p.name)}" aria-hidden="true">${esc(p.name[0])}</span>
                    <span class="who"><b>${esc(p.name)}</b><span>${p.limited ? (p.enabled ? 'Trip account, on' : 'Trip account, off') : p.host ? 'Family head' : 'Family'} \u00b7 ${esc(sum.text)}</span></span>
                    <span class="chev">${svg(ICON.chev)}</span>
                </summary>
                <div class="body">
                    <div class="sub-h">Quick prompts</div>
                    <div class="actions" style="margin-top:6px">
                        <button type="button" class="btn" data-quickprompt="install" data-name="${esc(p.name)}">Install the app</button>
                        <button type="button" class="btn" data-quickprompt="notifications" data-name="${esc(p.name)}">Turn on notifications</button>
                    </div>
                    ${helpHtml(p)}
                    <div class="sub-h">Text size (changes it on their phone)</div>
                    <div class="seg" role="group" aria-label="${esc(p.name)}'s text size">${SIZES.map(([k, l]) => `<button type="button" data-size="${k}" data-name="${esc(p.name)}" aria-pressed="${k === curSize}">${l}</button>`).join('')}</div>
                    <div class="sub-h">Notify them about</div>
                    <div class="seg" role="group" aria-label="${esc(p.name)}'s notifications">
                        ${[['all', 'All messages'], ['mentions', 'Mentions only'], ['off', 'Nothing']].map(([k, l]) => `<button type="button" data-msgs="${k}" data-name="${esc(p.name)}" aria-pressed="${k === msgs}">${l}</button>`).join('')}
                    </div>
                    <div class="sub-h">Devices</div>
                    <div>${devices}</div>
                    <div class="sub-h">Prompts</div>
                    <div>${prompts}</div>
                    <div class="sub-h">Passcode and ${esc('Face ID')}</div>
                    <p class="lead" style="margin-top:6px">${p.passcode.custom ? `${p.passcode.by === p.name ? `${esc(p.name)} chose their own passcode` : `${esc(p.passcode.by)} set a new passcode`} ${ago(p.passcode.changedAt)}.` : 'Still using the original passcode from the family.'}
                        ${p.passkeys.length ? ` Face ID or fingerprint is on for ${p.passkeys.map((k) => esc(k.device || 'a phone')).join(', ')}.` : ' No Face ID or fingerprint yet.'}
                        ${p.sessions ? ` Signed in on ${p.sessions} device${p.sessions === 1 ? '' : 's'} with it.` : ''}</p>
                    <form class="ctl" data-setpc="${esc(p.name)}" novalidate>
                        <label class="field-label" style="margin:10px 0 0" for="pc-${esc(p.name)}">Give ${esc(p.name)} a new passcode</label>
                        <div style="display:flex;gap:8px;flex-wrap:wrap"><input id="pc-${esc(p.name)}" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" style="flex:1;min-width:140px;min-height:44px;font:inherit;font-size:16px;padding:0 12px;border-radius:12px;border:1px solid var(--ch-line-strong);background:var(--input-bg, var(--ch-surface-2));color:var(--ch-text)">
                        <button type="submit" class="btn solid">Set passcode</button></div>
                        <p class="lead">Passcodes are stored scrambled, so nobody (not even you) can look them up. Setting a new one signs ${esc(p.name)} out everywhere; tell them the new one.</p>
                    </form>
                    <div class="actions" style="margin-top:6px">
                        ${p.passcode.custom ? `<button type="button" class="btn" data-resetpc="${esc(p.name)}">Go back to original passcode</button>` : ''}
                        ${p.passkeys.length ? `<button type="button" class="btn danger" data-rmpk="${esc(p.name)}">Turn off Face ID / fingerprint</button>` : ''}
                    </div>
                    <div class="sub-h">Account</div>
                    <div class="actions" style="margin-top:6px">
                        ${p.limited ? `<button type="button" class="btn ${p.enabled ? 'danger' : 'solid'}" data-toggle="${esc(p.name)}">${p.enabled ? 'Switch account off' : 'Switch account on'}</button>` : ''}
                        <button type="button" class="btn danger" data-signout="${esc(p.name)}">Sign out on every device</button>
                    </div>
                    ${p.signOutAt ? `<p class="lead" style="margin-top:8px">Last signed out everywhere ${ago(p.signOutAt)}.</p>` : ''}
                </div>
            </details>`;
        }).join('');
    }
    $('people').addEventListener('toggle', (e) => {
        const d = e.target.closest('[data-person]');
        if (!d) return;
        if (d.open) openPanels.add(d.dataset.person); else openPanels.delete(d.dataset.person);
    }, true);
    $('people').addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const name = b.dataset.name;
        if (b.dataset.quickprompt) {
            await act({ action: 'prompt', names: [name], type: b.dataset.quickprompt, push: true }, `Asked ${name}: ${PROMPT_LABEL[b.dataset.quickprompt].toLowerCase()}`);
        } else if (b.dataset.fix) {
            fastUntil = Date.now() + 90 * 1000;
            await act({ action: 'fix', name: b.dataset.fix }, `${b.dataset.fix}\u2019s app will refresh the next time it\u2019s open`);
        } else if (b.dataset.open) {
            const box = $('people').querySelector(`[data-openpush="${CSS.escape(name)}"]`);
            fastUntil = Date.now() + 90 * 1000;
            await act({ action: 'open', name, target: b.dataset.open, push: !!(box && box.checked) }, `Opening ${openTargets[b.dataset.open].label} on ${name}\u2019s phone`);
        } else if (b.dataset.testpush) {
            fastUntil = Date.now() + 3 * 60 * 1000;
            await act({ action: 'test-push', name: b.dataset.testpush }, `Test sent to ${b.dataset.testpush}`);
        } else if (b.dataset.lang) {
            await act({ action: 'language', name, lang: b.dataset.lang }, `${name}\u2019s app will switch to ${b.dataset.lang === 'pl' ? 'Polish' : 'English'} within a minute`);
        } else if (b.dataset.size) {
            await act({ action: 'text-size', name, size: b.dataset.size }, `${name}'s text size: ${SIZE_LABEL[b.dataset.size]}`);
        } else if (b.dataset.msgs) {
            await act({ action: 'notifications', name, messages: b.dataset.msgs }, `${name}'s notifications updated`);
        } else if (b.dataset.cancel) {
            await act({ action: 'cancel-prompt', name, id: b.dataset.cancel }, 'Prompt cancelled');
        } else if (b.dataset.forget) {
            await act({ action: 'forget-device', name, id: b.dataset.forget }, 'Device removed from the list');
        } else if (b.dataset.toggle) {
            const p = people.find((x) => x.name === b.dataset.toggle);
            await act({ action: 'enable', names: [p.name], enabled: !p.enabled }, `${p.name} switched ${p.enabled ? 'off' : 'on'}`);
        } else if (b.dataset.resetpc) {
            if (!confirm(`Set ${b.dataset.resetpc}'s passcode back to the original one? They'll be signed out everywhere.`)) return;
            await act({ action: 'reset-passcode', name: b.dataset.resetpc }, `${b.dataset.resetpc} is back on the original passcode`);
        } else if (b.dataset.rmpk) {
            if (!confirm(`Turn off Face ID / fingerprint for ${b.dataset.rmpk} on every phone?`)) return;
            await act({ action: 'remove-passkeys', name: b.dataset.rmpk }, 'Face ID / fingerprint turned off');
        } else if (b.dataset.signout) {
            if (!confirm(`Sign ${b.dataset.signout} out on every device? They'll need their passcode to sign back in.`)) return;
            await act({ action: 'sign-out', name: b.dataset.signout }, `${b.dataset.signout} will be signed out within a minute`);
        }
    });

    $('people').addEventListener('submit', async (e) => {
        const f = e.target.closest('[data-setpc]');
        if (!f) return;
        e.preventDefault();
        const name = f.dataset.setpc;
        const input = f.querySelector('input');
        const passcode = input.value.trim();
        if (passcode.length < 4) { toast('Use at least 4 letters or numbers.', true); return; }
        if (!confirm(`Set ${name}'s passcode to "${passcode}"? They'll be signed out everywhere and need the new one.`)) return;
        await act({ action: 'set-passcode', name, passcode }, `${name}'s new passcode is saved`);
    });

    async function act(body, done) {
        try {
            await api('POST', body);
            if (done) toast(done);
        } catch (e) {
            toast(e.message, true);
        }
        await load();
    }

    async function load() {
        try {
            const data = await api('GET');
            people = data.people || [];
            now = data.now || Date.now();
            openTargets = data.openTargets || {};
            if (data.tripInfo) renderTripInfo(data.tripInfo);
            $('loading').classList.add('hidden');
            $('send-card').classList.remove('hidden');
            $('send-push-wrap').classList.toggle('hidden', !data.pushReady);
            renderTrip();
            renderWho();
            // Don't redraw while a passcode is being typed.
            const typing = document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.type !== 'checkbox' && $('people').contains(document.activeElement) && document.activeElement.value;
            if (!typing) renderPeople();
        } catch (e) {
            $('loading').textContent = e.message;
        }
    }
    load();
    let lastLoad = Date.now();
    setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        const gap = Date.now() < fastUntil ? 5000 : 20000;
        if (Date.now() - lastLoad >= gap) { lastLoad = Date.now(); load(); }
    }, 1000);
})();
