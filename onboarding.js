// First-run welcome: after an update, each person is asked once to pick their theme and their robot.
// Shown on any page (except Meet while in a call) the first time they open the app after ONBOARD_VERSION changes.
// Their answers are saved to their account (settings.look / settings.robot); look.onboarded records that it's done.
(function () {
  const ONBOARD_VERSION = 1;
  if (window.__chowaniecOnboarding) return;
  window.__chowaniecOnboarding = true;

  const user = () => (window.getChowaniecUser && window.getChowaniecUser()) || null;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function loadSettings(u) {
    const res = await fetch('/.netlify/functions/settings', { headers: { 'X-Chowaniec-Key': u.key }, cache: 'no-store' });
    if (!res.ok) throw new Error('settings');
    return (await res.json()).settings || {};
  }
  async function saveLook(u, look) {
    try {
      await fetch('/.netlify/functions/settings', {
        method: 'POST', headers: { 'X-Chowaniec-Key': u.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: { look } })
      });
    } catch (e) { /* will ask again next time */ }
  }

  const css = `
  #ob-root{position:fixed;inset:0;z-index:2000;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.55);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:0;transition:opacity .35s ease}
  #ob-root.in{opacity:1}
  #ob-card{width:min(560px,100%);max-height:92dvh;display:flex;flex-direction:column;background:var(--surface,var(--bg,#fff));color:var(--text,var(--fg,#111));border-radius:28px 28px 0 0;box-shadow:0 -12px 50px rgba(0,0,0,.35);transform:translateY(40px);transition:transform .5s cubic-bezier(.2,1,.3,1);font-family:inherit;padding-bottom:env(safe-area-inset-bottom,0)}
  #ob-root.in #ob-card{transform:none}
  @media(min-width:640px){#ob-root{align-items:center}#ob-card{border-radius:28px;max-height:88dvh}}
  #ob-head{padding:22px 22px 6px;text-align:center}
  #ob-dots{display:flex;gap:6px;justify-content:center;margin-bottom:12px}
  #ob-dots i{width:8px;height:8px;border-radius:99px;background:currentColor;opacity:.2;transition:all .3s ease}
  #ob-dots i.on{opacity:1;width:22px;background:var(--accent,#7c3aed)}
  #ob-title{font-size:22px;font-weight:700;margin:0 0 4px}
  #ob-sub{font-size:14px;opacity:.7;margin:0}
  #ob-body{padding:14px 18px;overflow-y:auto;flex:1;min-height:200px;animation:ob-step .4s ease}
  @keyframes ob-step{from{opacity:0;transform:translateX(16px)}to{opacity:1;transform:none}}
  #ob-foot{display:flex;gap:10px;justify-content:space-between;align-items:center;padding:12px 18px 18px}
  .ob-btn{min-height:46px;padding:0 22px;border-radius:14px;border:0;font:600 15px inherit;cursor:pointer;transition:transform .15s ease,opacity .2s ease}
  .ob-btn:active{transform:scale(.96)}
  .ob-btn:focus:not(:focus-visible){outline:none}
  .ob-primary{background:var(--accent,#111);color:var(--accent-ink,#fff);flex:1;max-width:240px;margin-left:auto}
  .ob-ghost{background:transparent;color:inherit;opacity:.65}
  .ob-hello{text-align:center;padding:10px 0 4px}
  .ob-hello .ob-bot{width:120px;margin:0 auto 10px}
  @media(prefers-reduced-motion:reduce){#ob-root,#ob-card,#ob-body,.ob-btn{transition:none!important;animation:none!important}}`;

  function run(u, settings) {
    const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
    const root = document.createElement('div');
    root.id = 'ob-root'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'ob-title');
    root.innerHTML = `<div id="ob-card"><div id="ob-head"><div id="ob-dots"></div><h2 id="ob-title"></h2><p id="ob-sub"></p></div><div id="ob-body"></div><div id="ob-foot"></div></div>`;
    document.body.appendChild(root);
    requestAnimationFrame(() => root.classList.add('in'));
    const $ = (id) => root.querySelector(id);

    const first = String(u.name || '').split(' ')[0];
    const steps = [
      { title: `Welcome${first ? ', ' + esc(first) : ''}!`, sub: 'The app has a fresh look. Two quick choices make it yours.', render(body) {
        const robot = window.ChowaniecRobot ? window.ChowaniecRobot.mascot({ live: true, state: 'idle' }) : '';
        body.innerHTML = `<div class="ob-hello"><div class="ob-bot">${robot}</div><p style="opacity:.75;font-size:15px;margin:0">Pick a theme and a robot helper. You can change them any time in Settings.</p></div>`;
        const bob = body.querySelector('.bob'); if (bob) { bob.dataset.state = 'listening'; }
      }, next: "Let's go" },
      { title: 'Pick your theme', sub: 'Colors, seasons, gradients, or make your own.', render(body) {
        if (window.ChowaniecTheme && window.ChowaniecTheme.mountPicker) window.ChowaniecTheme.mountPicker(body, {});
        else body.innerHTML = '<p style="text-align:center">The theme picker didn\u2019t load. <button type="button" class="ob-btn ob-ghost" data-reload>Reload</button></p>';
      }, next: 'Next' },
      { title: 'Choose your robot', sub: 'Pick a helper and dress it up.', render(body) {
        if (window.ChowaniecRobot && window.ChowaniecRobot.mountPicker) window.ChowaniecRobot.mountPicker(body, {});
        else body.innerHTML = '<p style="text-align:center">The robot picker didn\u2019t load. <button type="button" class="ob-btn ob-ghost" data-reload>Reload</button></p>';
      }, next: 'All done' }
    ];
    let i = 0;

    function show() {
      const s = steps[i];
      $('#ob-dots').innerHTML = steps.map((_, n) => `<i class="${n === i ? 'on' : ''}"></i>`).join('');
      $('#ob-title').textContent = s.title.replace(/&amp;/g, '&');
      $('#ob-sub').textContent = s.sub;
      const body = $('#ob-body'); body.style.animation = 'none'; void body.offsetWidth; body.style.animation = ''; body.innerHTML = '';
      s.render(body);
      $('#ob-foot').innerHTML = `${i > 0 ? '<button class="ob-btn ob-ghost" data-back type="button">Back</button>' : '<button class="ob-btn ob-ghost" data-skip type="button">Skip for now</button>'}<button class="ob-btn ob-primary" data-next type="button">${s.next}</button>`;
      $('#ob-foot').querySelector('[data-next]').focus({ preventScroll: true });
    }
    async function finish(skipped) {
      // The pickers already saved the person's choices; this just records that the welcome is done.
      if (window.ChowaniecTheme && window.ChowaniecTheme.markOnboarded) { try { await window.ChowaniecTheme.markOnboarded(ONBOARD_VERSION); } catch (e) { await saveLook(u, { onboarded: ONBOARD_VERSION }); } }
      else await saveLook(u, { onboarded: ONBOARD_VERSION });
      try { localStorage.setItem(`chowaniec_onboarded_${u.name}`, String(ONBOARD_VERSION)); } catch (e) { /* storage blocked */ }
      root.classList.remove('in');
      setTimeout(() => { root.remove(); style.remove(); }, reduced() ? 0 : 450);
      if (!skipped && window.ChowaniecHaptics) window.ChowaniecHaptics.tap('success');
    }
    root.addEventListener('click', (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.hasAttribute('data-next')) { if (i < steps.length - 1) { i++; show(); } else finish(false); }
      else if (t.hasAttribute('data-back')) { i--; show(); }
      else if (t.hasAttribute('data-skip')) finish(true);
      else if (t.hasAttribute('data-reload')) {
        (async () => {
          try {
            const regs = await (navigator.serviceWorker ? navigator.serviceWorker.getRegistrations() : []);
            await Promise.all(regs.map((r) => r.unregister()));
            if (window.caches) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
          } catch (err) { /* reload anyway */ }
          location.reload();
        })();
      }
    });
    root.addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(true); });
    show();
  }

  // ---------- What's new ----------
  // A short swipe-through of what changed, shown once per person for each WHATS_NEW_VERSION, never in the same
  // visit as the welcome above. Done is saved on this device and in their settings (look.whatsNew).
  const WHATS_NEW_VERSION = 1;
  const WN_KEY = (u) => `chowaniec_whatsnew_${u.name}`;
  const ICON = (n) => ({
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    sparkles: '<path d="m12 3-1.9 5.8L4 10.6l6.1 1.9L12 18l1.9-5.5L20 10.6l-6.1-1.8Z"/>',
    chart: '<path d="M3 3v18h18"/><path d="M8 17V9"/><path d="M13 17V5"/><path d="M18 17v-6"/>',
    bell: '<path d="M10.3 21a2 2 0 0 0 3.4 0"/><path d="M3.3 15.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3"/>',
    check: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    video: '<path d="m22 8-6 4 6 4V8Z"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    layout: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    board: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.5 12.9 17 22l-5-3-5 3 1.5-9.1"/>',
    flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.3.4 1.2 1.3 2.3 2.5 2.8Z"/>',
    heart: '<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z"/>'
  }[n] || '');
  const svg = (n, s) => `<svg width="${s || 22}" height="${s || 22}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON(n)}</svg>`;

  const WN_CARDS = [
    { icon: 'pen', title: 'Notes look finished while you type', text: 'Bold, headings, tables and diagrams show up as you write. The Markdown marks stay faint, and "Show raw" gives you the plain text.', href: '/notes/', mock: `
      <div class="wn-note"><p><span class="wn-mk">#</span> <b class="wn-h">Trip plan</b></p><p>We fly <span class="wn-mk">**</span><b>Saturday</b><span class="wn-mk">**</span></p>
      <div class="wn-table"><i>Who</i><i>Seat</i><span>Lily</span><span>12A</span><span>Gabe</span><span>12B</span></div></div>` },
    { icon: 'sparkles', title: 'The AI edits with your OK', text: 'Ask it to change something, approve the changes, and watch its purple cursor type them in. Select text for quick fixes, or type / for a menu.', href: '/notes/', mock: `
      <div class="wn-note"><p><s class="wn-del">Pack snacks</s></p><p class="wn-type">Pack snacks and water<span class="wn-cur"><em>AI</em></span></p>
      <div class="wn-pills"><span>Rewrite</span><span>Shorten</span><span>Fix</span><span>/ menu</span></div></div>` },
    { icon: 'chart', title: 'Diagrams, seat charts and charts', text: 'Plane seats you can drag around, stage layouts, charts, countdowns and agenda timers, right inside a note.', href: '/notes/', mock: `
      <div class="wn-row"><div class="wn-seats">${['o', 'o', '', 'p', 'b', '', '', '', ''].map((c) => `<i class="${c}"></i>`).join('')}</div>
      <div class="wn-bars"><i style="height:45%"></i><i style="height:80%"></i><i style="height:60%"></i><i style="height:95%"></i></div></div>` },
    { icon: 'bell', title: 'Reminders that don’t give up', text: 'Add ⏰ reminders to any checklist. People get a notification, and another every 2 hours until it’s ticked. Home shows what’s coming up, with a big countdown on travel days.', href: '/', mock: `
      <div class="wn-note"><p><span class="wn-box"></span><span class="wn-at">@Nicole</span> Check in <span class="wn-when">⏰ Fri · 8:00 AM</span></p>
      <div class="wn-count"><small>Next: Takeoff</small><b>2h 14m</b></div></div>` },
    { icon: 'check', title: 'My tasks, from every note', text: 'Anything with your name on it, in one list. It’s in Notes (My tasks) and on Home, and you can tick it right there.', href: '/notes/?filter=tasks', mock: `
      <div class="wn-note">${['Bring the tripod', 'Edit the intro', 'Charge phones'].map((t, i) => `<p><span class="wn-box${i === 0 ? ' on' : ''}"></span>${t}</p>`).join('')}</div>` },
    { icon: 'video', title: 'Meetings catch you up', text: 'Joined late? Catch me up tells you what you missed and what needs you. After the meeting, everyone gets just their own to-dos.', href: '/meet/', mock: `
      <div class="wn-bubble"><b>Catch me up</b><p>• Filming moved to Saturday</p><p>• Props list is done</p><p class="wn-needs">Needs you: bring the tripod</p></div>` },
    { icon: 'search', title: 'Ask your notes anything', text: 'Type a question in Notes search, like “what did we decide about filming?”, and the AI answers with links.', href: '/notes/', mock: `
      <div class="wn-search">What did we decide about filming?</div><div class="wn-answer">Saturday at 10, at the park. <u>Meeting: filming</u></div>` },
    { icon: 'message', title: 'Comments, history and approval', text: 'Comment on a line and tap “AI, fix this”. Bring back any older version, mark a note approved, or show it big with Presenter view or print it.', href: '/notes/', mock: `
      <div class="wn-bubble"><b>Vicky</b><p>I liked the old title more</p></div><div class="wn-row"><span class="wn-ok">✓ Approved by Nicole</span><span class="wn-chip">History</span></div>` },
    { icon: 'layout', title: 'Templates and note links', text: 'Start from a video plan, shot list, meeting agenda or trip day. Type [[ to link another note.', href: '/notes/', mock: `
      <div class="wn-tiles"><span>Video plan</span><span>Shot list</span><span>Trip day</span></div><p class="wn-link">see <u>Packing list</u></p>` },
    { icon: 'board', title: 'Content board', text: 'Every video from idea to posted. Drag cards along, and let the AI update it from meeting notes.', href: '/board/', mock: `
      <div class="wn-cols">${['Idea', 'Filmed', 'Posted'].map((c, i) => `<div><small>${c}</small>${'<i></i>'.repeat(3 - i)}</div>`).join('')}</div>` },
    { icon: 'award', title: 'Ambassador hub', text: 'Monthly checklists for ambassadors, one screen to see who’s on track, and a summary for Nicole each month.', href: '/ambassadors/', mock: `
      <div class="wn-note">${[['Zoe', 90, 'On track'], ['Max', 30, 'Behind']].map(([n, p, s]) => `<p class="wn-amb"><span>${n}</span><i><b style="width:${p}%"></b></i><em class="${p < 50 ? 'late' : ''}">${s}</em></p>`).join('')}</div>` },
    { icon: 'flame', title: 'New games', text: 'Kitchen Rush: cook and serve together. Family Restaurant: run one shared restaurant, day after day.', href: '/games/', mock: `
      <div class="wn-row"><span class="wn-game" style="--g1:#fb923c;--g2:#dc2626">${svg('flame', 30)}</span><span class="wn-game" style="--g1:#f472b6;--g2:#be185d">${svg('award', 30)}</span></div>` },
    { icon: 'heart', title: 'Tell us what you think', text: 'Got an idea, or something isn’t working? Tap “Idea or problem?” in More (All apps). It sends Gabriel a note with a screenshot.', action: 'feedback', mock: `
      <div class="wn-fb">${svg('sparkles', 20)}<span><b>Idea or problem?</b><small>Tell Gabriel, with a screenshot</small></span></div>` }
  ];

  const wnCss = `
  #wn-root{position:fixed;inset:0;z-index:2000;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.55);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:0;transition:opacity .35s ease}
  #wn-root.in{opacity:1}
  #wn-card{width:min(520px,100%);max-height:94dvh;display:flex;flex-direction:column;background:var(--surface,var(--bg,#fff));color:var(--text,var(--fg,#111));border-radius:28px 28px 0 0;box-shadow:0 -12px 50px rgba(0,0,0,.35);transform:translateY(40px);transition:transform .5s cubic-bezier(.2,1,.3,1);padding-bottom:env(safe-area-inset-bottom,0);font-family:inherit;overflow:hidden}
  #wn-root.in #wn-card{transform:none}
  @media(min-width:640px){#wn-root{align-items:center}#wn-card{border-radius:28px}}
  .wn-top{display:flex;align-items:center;justify-content:space-between;padding:14px 16px 0}
  .wn-top small{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.55}
  .wn-skip{min-height:40px;padding:0 12px;border:0;background:transparent;color:inherit;opacity:.6;font:600 14px inherit;cursor:pointer;border-radius:12px}
  .wn-stage{position:relative;overflow:hidden;touch-action:pan-y}
  .wn-track{display:flex;transition:transform .45s cubic-bezier(.2,1,.3,1)}
  .wn-slide{flex:0 0 100%;box-sizing:border-box;padding:10px 22px 6px;text-align:center}
  .wn-art{height:176px;margin:4px 0 16px;border-radius:22px;background:linear-gradient(160deg,color-mix(in srgb,var(--accent,#7c3aed) 16%,transparent),color-mix(in srgb,var(--accent,#7c3aed) 4%,transparent));display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:14px;box-sizing:border-box;overflow:hidden}
  .wn-badge{width:46px;height:46px;border-radius:15px;margin:0 auto 10px;background:var(--accent,#7c3aed);color:var(--accent-ink,#fff);display:flex;align-items:center;justify-content:center;box-shadow:0 10px 20px -10px var(--accent,#7c3aed)}
  .wn-slide h2{font-size:21px;font-weight:700;margin:0 0 6px;line-height:1.25}
  .wn-slide p.wn-text{font-size:15px;line-height:1.45;opacity:.75;margin:0 auto;max-width:400px}
  .wn-try{display:inline-flex;align-items:center;gap:6px;margin-top:12px;min-height:40px;padding:0 16px;border-radius:99px;border:1.5px solid var(--line-strong,rgba(127,127,127,.3));background:transparent;color:inherit;font:600 14px inherit;text-decoration:none;cursor:pointer}
  .wn-dots{display:flex;gap:5px;justify-content:center;padding:14px 18px 0}
  .wn-dots i{width:6px;height:6px;border-radius:99px;background:currentColor;opacity:.2;transition:all .3s ease}
  .wn-dots i.on{opacity:1;width:18px;background:var(--accent,#7c3aed)}
  .wn-foot{display:flex;align-items:center;gap:10px;padding:10px 18px 18px}
  .wn-foot .wn-next{flex:1}
  .wn-btn{min-height:48px;padding:0 22px;border-radius:15px;border:0;font:700 15px inherit;cursor:pointer;transition:transform .15s}
  .wn-btn:active{transform:scale(.96)}
  .wn-back{background:transparent;color:inherit;opacity:.6;padding:0 14px}
  .wn-next{background:var(--accent,#111);color:var(--accent-ink,#fff);min-width:128px}
  /* the little pictures */
  .wn-note{width:min(300px,92%);background:var(--surface,#fff);color:var(--text,#111);border-radius:14px;padding:10px 14px;text-align:left;font-size:13px;box-shadow:0 8px 22px -14px rgba(0,0,0,.5)}
  .wn-note p{margin:4px 0;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .wn-mk{opacity:.35;font-family:ui-monospace,monospace;font-size:11px}
  .wn-h{font-family:'Playfair Display',Georgia,serif;font-size:17px}
  .wn-table{display:grid;grid-template-columns:1fr 1fr;border:1px solid rgba(127,127,127,.25);border-radius:8px;overflow:hidden;margin-top:6px;font-size:12px}
  .wn-table i,.wn-table span{padding:3px 8px;border-top:1px solid rgba(127,127,127,.18)}
  .wn-table i{font-style:normal;font-size:10px;text-transform:uppercase;opacity:.6;border-top:0;background:rgba(127,127,127,.08)}
  .wn-del{color:#dc2626;background:rgba(239,68,68,.12);border-radius:4px;padding:0 3px}
  .wn-type{position:relative}
  .wn-cur{display:inline-block;width:2px;height:16px;background:#7c3aed;position:relative;animation:wn-blink 1s steps(2) infinite;margin-left:1px}
  .wn-cur em{position:absolute;bottom:100%;left:0;background:#7c3aed;color:#fff;font:700 9px/1 sans-serif;font-style:normal;padding:2px 4px;border-radius:4px 4px 4px 0}
  @keyframes wn-blink{50%{opacity:.3}}
  .wn-pills{display:flex;gap:4px;margin-top:8px;flex-wrap:wrap}
  .wn-pills span,.wn-chip{background:#111;color:#fff;border-radius:99px;font-size:11px;font-weight:600;padding:3px 9px}
  .wn-row{display:flex;gap:16px;align-items:center;justify-content:center}
  .wn-seats{display:grid;grid-template-columns:repeat(3,26px);gap:5px;padding:10px;border-radius:22px 22px 10px 10px;background:var(--surface,#fff);box-shadow:0 8px 22px -14px rgba(0,0,0,.5)}
  .wn-seats i{height:22px;border-radius:6px;border:1.5px solid rgba(127,127,127,.35)}
  .wn-seats i.o{background:#f97316;border-color:#f97316}.wn-seats i.p{background:#ec4899;border-color:#ec4899}.wn-seats i.b{background:#3b82f6;border-color:#3b82f6}
  .wn-bars{display:flex;align-items:flex-end;gap:6px;height:96px;padding:10px;border-radius:12px;background:var(--surface,#fff);box-shadow:0 8px 22px -14px rgba(0,0,0,.5)}
  .wn-bars i{width:16px;border-radius:4px 4px 0 0;background:#3b82f6;animation:wn-grow .9s cubic-bezier(.2,1,.3,1) both}
  .wn-bars i:nth-child(2){animation-delay:.1s;background:#f97316}.wn-bars i:nth-child(3){animation-delay:.2s}.wn-bars i:nth-child(4){animation-delay:.3s;background:#22c55e}
  @keyframes wn-grow{from{transform:scaleY(0);transform-origin:bottom}to{transform:scaleY(1);transform-origin:bottom}}
  .wn-box{width:14px;height:14px;border-radius:4px;border:1.5px solid rgba(127,127,127,.5);flex:none}
  .wn-box.on{background:#111;border-color:#111}
  .wn-at{color:#6d28d9;font-weight:600}
  .wn-when{background:#fff7ed;color:#c2410c;border-radius:99px;padding:1px 7px;font-weight:600;font-size:11px}
  .wn-count{display:flex;align-items:baseline;justify-content:space-between;margin-top:8px;border-top:1px solid rgba(127,127,127,.18);padding-top:6px}
  .wn-count small{opacity:.7}.wn-count b{font-size:24px;color:#ea580c;font-variant-numeric:tabular-nums}
  .wn-bubble{width:min(290px,92%);text-align:left;background:#18181b;color:#f4f4f5;border-radius:16px;padding:10px 14px;font-size:12.5px}
  .wn-bubble b{display:block;margin-bottom:4px}.wn-bubble p{margin:2px 0;opacity:.85}.wn-needs{color:#fbbf24;opacity:1!important;font-weight:600}
  .wn-search{width:min(300px,92%);background:var(--surface,#fff);color:var(--text,#111);border-radius:12px;padding:9px 12px;font-size:13px;text-align:left;box-shadow:0 8px 22px -14px rgba(0,0,0,.5)}
  .wn-answer{width:min(300px,92%);background:#f5f3ff;color:#4c1d95;border-radius:12px;padding:9px 12px;font-size:13px;text-align:left}
  .wn-ok{background:#ecfdf5;color:#065f46;border-radius:99px;padding:4px 10px;font-size:12px;font-weight:700}
  .wn-tiles{display:flex;gap:6px}
  .wn-tiles span{background:var(--surface,#fff);color:var(--text,#111);border-radius:12px;padding:12px 10px;font-size:12px;font-weight:600;box-shadow:0 8px 22px -14px rgba(0,0,0,.5)}
  .wn-link{font-size:14px;margin:0}.wn-link u{color:#4f46e5;font-weight:600}
  .wn-cols{display:flex;gap:8px}
  .wn-cols div{width:78px;background:rgba(127,127,127,.12);border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:5px;min-height:100px}
  .wn-cols small{font-size:10px;font-weight:700;text-transform:uppercase;opacity:.6;text-align:left}
  .wn-cols i{height:22px;border-radius:6px;background:var(--surface,#fff);box-shadow:0 2px 6px -3px rgba(0,0,0,.4)}
  .wn-amb span{width:34px;font-weight:600}.wn-amb i{flex:1;height:8px;border-radius:99px;background:rgba(127,127,127,.2);overflow:hidden}.wn-amb b{display:block;height:100%;background:#22c55e}
  .wn-amb em{font-style:normal;font-size:11px;font-weight:700;color:#15803d}.wn-amb em.late{color:#dc2626}.wn-amb:last-child b{background:#f59e0b}
  .wn-game{width:76px;height:76px;border-radius:22px;color:#fff;display:flex;align-items:center;justify-content:center;background:linear-gradient(150deg,var(--g1),var(--g2));box-shadow:0 12px 24px -14px var(--g2)}
  .wn-fb{display:flex;align-items:center;gap:10px;background:var(--surface,#fff);color:var(--text,#111);border-radius:16px;padding:12px 16px;text-align:left;box-shadow:0 8px 22px -14px rgba(0,0,0,.5)}
  .wn-fb svg{color:#7c3aed}.wn-fb b{display:block;font-size:14px}.wn-fb small{font-size:12px;opacity:.6}
  @media(prefers-reduced-motion:reduce){#wn-root,#wn-card,.wn-track,.wn-btn{transition:none!important}.wn-cur,.wn-bars i{animation:none!important}}`;

  function runWhatsNew(u) {
    if (document.getElementById('wn-root') || document.getElementById('ob-root')) return;
    const style = document.createElement('style'); style.id = 'wn-css'; style.textContent = wnCss; document.head.appendChild(style);
    const root = document.createElement('div');
    root.id = 'wn-root'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'What’s new');
    const N = WN_CARDS.length;
    root.innerHTML = `<div id="wn-card"><div class="wn-top"><small>What’s new</small><button type="button" class="wn-skip" data-wn="skip">Skip</button></div>
      <div class="wn-stage"><div class="wn-track">${WN_CARDS.map((c, i) => `<section class="wn-slide" aria-roledescription="slide" aria-label="${i + 1} of ${N}">
        <div class="wn-art" aria-hidden="true">${c.mock}</div>
        <div class="wn-badge">${svg(c.icon)}</div><h2>${esc(c.title)}</h2><p class="wn-text">${esc(c.text)}</p>
        ${c.action === 'feedback' ? '<button type="button" class="wn-try" data-wn="feedback">Send an idea</button>' : c.href ? `<a class="wn-try" href="${c.href}" data-wn="try">Try it</a>` : ''}</section>`).join('')}</div></div>
      <div class="wn-dots" aria-hidden="true">${WN_CARDS.map(() => '<i></i>').join('')}</div>
      <div class="wn-foot"><button type="button" class="wn-btn wn-back" data-wn="back">Back</button><button type="button" class="wn-btn wn-next" data-wn="next">Next</button></div></div>`;
    document.body.appendChild(root);
    requestAnimationFrame(() => root.classList.add('in'));
    const track = root.querySelector('.wn-track');
    let i = 0;
    const show = () => {
      track.style.transform = `translateX(${-i * 100}%)`;
      root.querySelectorAll('.wn-dots i').forEach((d, n) => d.classList.toggle('on', n === i));
      root.querySelectorAll('.wn-slide').forEach((s, n) => { s.setAttribute('aria-hidden', String(n !== i)); s.querySelectorAll('a,button').forEach((b) => { b.tabIndex = n === i ? 0 : -1; }); });
      root.querySelector('[data-wn="back"]').style.visibility = i ? 'visible' : 'hidden';
      root.querySelector('[data-wn="next"]').textContent = i === N - 1 ? 'Done' : 'Next';
      // Restart the little animations on the slide that's showing.
      const art = root.querySelectorAll('.wn-art')[i];
      if (art && !reduced()) { art.style.animation = 'none'; void art.offsetWidth; art.style.animation = ''; art.querySelectorAll('.wn-bars i').forEach((b) => { b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; }); }
    };
    const done = async () => {
      try { localStorage.setItem(WN_KEY(u), String(WHATS_NEW_VERSION)); } catch (e) { /* storage blocked */ }
      saveLook(u, { whatsNew: WHATS_NEW_VERSION });
      root.classList.remove('in');
      setTimeout(() => { root.remove(); style.remove(); }, reduced() ? 0 : 450);
    };
    const go = (d) => { const n = Math.max(0, Math.min(N - 1, i + d)); if (n !== i) { i = n; show(); if (window.ChowaniecHaptics) window.ChowaniecHaptics.tap('selection'); } };
    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-wn]'); if (!t) return;
      const w = t.dataset.wn;
      if (w === 'next') { if (i === N - 1) done(); else go(1); }
      else if (w === 'back') go(-1);
      else if (w === 'skip') done();
      else if (w === 'try') { try { localStorage.setItem(WN_KEY(u), String(WHATS_NEW_VERSION)); } catch (x) { /* ignore */ } saveLook(u, { whatsNew: WHATS_NEW_VERSION }); }
      else if (w === 'feedback') { done(); setTimeout(() => { if (window.ChowaniecOpenFeedback) window.ChowaniecOpenFeedback({ type: 'idea' }); }, 350); }
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') done();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    });
    // Swipe left / right.
    const stage = root.querySelector('.wn-stage');
    let x0 = null, y0 = 0, dx = 0;
    stage.addEventListener('pointerdown', (e) => { if (e.target.closest('a,button')) return; x0 = e.clientX; y0 = e.clientY; dx = 0; track.style.transition = 'none'; });
    stage.addEventListener('pointermove', (e) => {
      if (x0 == null) return;
      dx = e.clientX - x0;
      if (Math.abs(e.clientY - y0) > Math.abs(dx) && Math.abs(dx) < 10) return;
      track.style.transform = `translateX(calc(${-i * 100}% + ${dx}px))`;
    });
    const end = () => { if (x0 == null) return; x0 = null; track.style.transition = ''; if (dx < -50) go(1); else if (dx > 50) go(-1); else show(); };
    stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end); stage.addEventListener('pointerleave', end);
    show();
    root.querySelector('[data-wn="next"]').focus({ preventScroll: true });
  }

  async function maybeWhatsNew(u, settings, force) {
    if (!u || u.name === 'Guest' || u.limited) return;
    if (!force) {
      try { if (Number(localStorage.getItem(WN_KEY(u))) >= WHATS_NEW_VERSION) return; } catch (e) { /* storage blocked */ }
      let s = settings;
      if (!s) { try { s = await loadSettings(u); } catch (e) { return; } }
      if ((s.look && s.look.whatsNew) >= WHATS_NEW_VERSION) { try { localStorage.setItem(WN_KEY(u), String(WHATS_NEW_VERSION)); } catch (e) { /* ignore */ } return; }
      if (/^\/meet\/?/.test(location.pathname) && document.getElementById('call-screen') && !document.getElementById('call-screen').classList.contains('hidden')) return;
    }
    runWhatsNew(u);
  }

  async function start(tries, force) {
    tries = tries || 0;
    if (!force && /[?&]welcome=1\b/.test(location.search)) force = true;   // chowaniec.net/?welcome=1 shows it again
    if (/[?&]whatsnew=1\b/.test(location.search)) { const uu = user(); if (uu && uu.key) { maybeWhatsNew(uu, null, true); return; } }
    const u = user();
    if (!u || !u.key) { if (tries < 60) setTimeout(() => start(tries + 1), 2000); return; }   // signed in later on this page (the hub)
    if (u.name === 'Guest' || u.limited) return;   // the vacation accounts skip the tour of features they can't use
    if (/^\/meet\/?/.test(location.pathname) && document.getElementById('call-screen') && !document.getElementById('call-screen').classList.contains('hidden')) return;
    // Welcome already done: maybe show what's new instead (never both in one visit).
    try { if (!force && Number(localStorage.getItem(`chowaniec_onboarded_${u.name}`)) >= ONBOARD_VERSION) { maybeWhatsNew(u); return; } } catch (e) { /* storage blocked */ }
    let settings;
    try { settings = await loadSettings(u); } catch (e) { return; }
    if (!force && (settings.look && settings.look.onboarded) >= ONBOARD_VERSION) {
      try { localStorage.setItem(`chowaniec_onboarded_${u.name}`, String(ONBOARD_VERSION)); } catch (e) { /* storage blocked */ }
      maybeWhatsNew(u, settings);
      return;
    }
    // Make sure the full theme and robot pickers are loaded. A device can hold an older copy of these scripts
    // right after an update, so if a picker is missing, fetch a fresh copy (the new address skips the old cache).
    const themeOk = () => window.ChowaniecTheme && typeof window.ChowaniecTheme.mountPicker === 'function';
    const robotOk = () => window.ChowaniecRobot && typeof window.ChowaniecRobot.mountPicker === 'function';
    const waitFor = async (ok, ms) => { for (let n = 0; n < ms / 150 && !ok(); n++) await new Promise((r) => setTimeout(r, 150)); return ok(); };
    const fresh = (src) => new Promise((resolve) => {
      const sc = document.createElement('script');
      sc.src = `${src}?fresh=${Date.now()}`; sc.onload = () => resolve(true); sc.onerror = () => resolve(false);
      document.head.appendChild(sc);
    });
    if (!window.ChowaniecRobot) { const sc = document.createElement('script'); sc.src = '/robot.js'; document.head.appendChild(sc); }
    if (!(await waitFor(robotOk, 2500))) { await fresh('/robot.js'); await waitFor(robotOk, 2500); }
    if (!(await waitFor(themeOk, 1500))) { await fresh('/theme.js'); await waitFor(themeOk, 2500); }
    run(u, settings);
  }
  window.ChowaniecOnboarding = {
    replay: () => { if (!document.getElementById('ob-root')) start(0, true); },
    whatsNew: () => { const u = user(); if (u && u.key) maybeWhatsNew(u, null, true); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(() => start(0), 600)); else setTimeout(() => start(0), 600);
})();
