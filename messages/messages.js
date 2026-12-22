// Messages: your direct message conversations (with family members and the AI).
(function () {
  'use strict';
  var S = window.ChowaniecSettings, $ = S.$, esc = S.esc;
  var COLORS = ['#e11d48', '#2563eb', '#0d9488', '#d97706', '#7c3aed', '#db2777', '#475569'];
  function colorFor(name) { var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0; return COLORS[h % COLORS.length]; }
  function avatar(d) {
    if (d.ai) return '<span class="dm-av ai">' + (window.ChowaniecRobot ? window.ChowaniecRobot.face() : 'AI') + '</span>';
    return '<span class="dm-av" style="background:' + colorFor(d.name) + '">' + esc(d.name.charAt(0).toUpperCase()) + '</span>';
  }
  function when(iso) {
    var d = new Date(iso), now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  function svg(d, w) { return '<svg width="' + (w || 14) + '" height="' + (w || 14) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
  var IC_PIN = svg('<path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>');
  var IC_MUTE = svg('<path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7M10.3 21a1.94 1.94 0 0 0 3.4 0M2 2l20 20"/>');
  var IC_DOTS = svg('<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>', 20);
  var PIN_KEY = 'chowaniec_dm_pins';
  function pins() { try { return JSON.parse(localStorage.getItem(PIN_KEY) || '[]'); } catch (e) { return []; } }
  function savePins(list) { try { localStorage.setItem(PIN_KEY, JSON.stringify(list)); } catch (e) { /* storage unavailable */ } }
  function hap(k) { if (window.ChowaniecHaptics) window.ChowaniecHaptics.tap(k); }
  var byId = {};
  var busy = false;      // a row is being swiped or opened: don't redraw under the finger
  var ACTS_W = 216;

  function row(d) {
    byId[d.id] = d;
    var last = d.last ? ((d.last.onBehalfOf ? 'AI for ' + d.last.onBehalfOf : d.last.user) + ': ' + d.last.text) : 'Say hello';
    var pinned = pins().indexOf(d.id) >= 0;
    var muted = !!d.mutedUntil;
    return '<div class="dm-swipe" data-sw="' + esc(d.id) + '">' +
      '<div class="dm-acts">' +
        '<button type="button" class="a-pin" data-act="pin">' + (pinned ? 'Unpin' : 'Pin') + '</button>' +
        '<button type="button" class="a-mute" data-act="mute">' + (muted ? 'Unmute' : 'Mute') + '</button>' +
        '<button type="button" class="a-read" data-act="read">Mark read</button>' +
      '</div>' +
      '<a class="dm-row" href="/group/?room=' + encodeURIComponent(d.id) + '" data-dm="' + esc(d.id) + '">' + avatar(d) +
      '<span class="dm-main"><span class="dm-name">' + esc(d.name) + (pinned ? '<span class="dm-pin" title="Pinned" aria-label="Pinned">' + IC_PIN + '</span>' : '') + (muted ? '<span class="dm-mutedi" title="Muted" aria-label="Muted">' + IC_MUTE + '</span>' : '') + '</span><br><span class="dm-last">' + esc(last) + '</span></span>' +
      (d.last ? '<span class="dm-time">' + esc(when(d.last.createdAt)) + '</span>' : '') +
      (d.unread ? '<span class="dm-badge" aria-label="' + d.unread + ' unread">' + d.unread + '</span>' : '') +
      '<button type="button" class="dm-more" data-more="1" aria-label="Pin, mute or mark read">' + IC_DOTS + '</button></a></div>';
  }

  function sortTalked(list) {
    var p = pins();
    return list.slice().sort(function (a, b) {
      var pa = p.indexOf(a.id) >= 0 ? 1 : 0, pb = p.indexOf(b.id) >= 0 ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return a.last.createdAt < b.last.createdAt ? 1 : -1;
    });
  }

  var lastDms = [];
  function draw() {
    var talked = sortTalked(lastDms.filter(function (d) { return d.last; }));
    var others = lastDms.filter(function (d) { return !d.last; });
    $('talked').innerHTML = talked.length ? talked.map(row).join('') : '<p class="dm-empty">No conversations yet. Pick someone below.</p>';
    $('others').innerHTML = others.length ? others.map(row).join('') : '<p class="dm-empty">You are already talking with everyone.</p>';
  }
  // A copy of the list is kept on this device so it opens instantly and still shows without a connection.
  function cacheKey() {
    var u = window.getChowaniecUser ? window.getChowaniecUser() : null;
    return 'chowaniec_dms_cache_' + String((u && u.name) || '').toLowerCase();
  }
  function readCache() { try { var v = JSON.parse(localStorage.getItem(cacheKey()) || 'null'); return v && Array.isArray(v.dms) ? v : null; } catch (e) { return null; } }
  function writeCache(dms) { try { localStorage.setItem(cacheKey(), JSON.stringify({ at: Date.now(), dms: dms })); } catch (e) { /* storage full */ } }
  var lastSum = null;
  function offlineNote(show, at) {
    var el = document.getElementById('dm-offline');
    if (!show) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('p');
      el.id = 'dm-offline';
      el.className = 'dm-empty';
      el.setAttribute('role', 'status');
      var talked = $('talked');
      talked.parentNode.insertBefore(el, talked);
    }
    el.textContent = 'You’re offline. Showing your chats as of ' + (at ? when(new Date(at).toISOString()) : 'earlier') + '.';
  }
  function load() {
    if (busy) return Promise.resolve();
    return S.api('/.netlify/functions/group?dms=1').then(function (data) {
      if (busy) return;
      lastDms = data.dms || [];
      writeCache(lastDms);
      offlineNote(false);
      draw();
      // When the unread numbers change, bring the app icon badge up to date too.
      var sum = lastDms.reduce(function (a, d) { return a + (d.unread || 0); }, 0);
      if (lastSum !== null && sum !== lastSum && window.ChowaniecBadge) window.ChowaniecBadge.refresh(true);
      lastSum = sum;
      return true;
    }).catch(function (e) {
      var cached = readCache();
      if (cached && (!e.status || navigator.onLine === false)) {
        if (!lastDms.length) { lastDms = cached.dms; draw(); }
        offlineNote(true, cached.at);
        return false;
      }
      if (!lastDms.length) $('talked').innerHTML = '<p class="dm-empty">' + esc(e.message) + '</p>';
      return false;
    });
  }

  // ---- swipe a row left to show Pin / Mute / Mark read (the three-dots button does the same)
  var openRow = null;
  function setX(sw, x, animate) {
    var r = sw.querySelector('.dm-row');
    sw.classList.toggle('dragging', !animate);
    r.style.transform = x ? 'translateX(' + x + 'px)' : '';
  }
  function closeRow() {
    if (openRow) { setX(openRow, 0, true); openRow = null; }
    busy = false;
  }
  function openIt(sw) {
    if (openRow && openRow !== sw) closeRow();
    openRow = sw; busy = true;
    setX(sw, -ACTS_W, true);
    hap('light');
  }
  var drag = null;
  document.addEventListener('pointerdown', function (e) {
    var sw = e.target.closest && e.target.closest('.dm-swipe');
    if (!sw || e.target.closest('.dm-acts') || e.target.closest('[data-more]')) { if (!(e.target.closest && e.target.closest('.dm-acts'))) closeRow(); return; }
    if (openRow && openRow !== sw) closeRow();
    drag = { sw: sw, x: e.clientX, y: e.clientY, base: openRow === sw ? -ACTS_W : 0, mode: null, dx: 0 };
  });
  document.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.mode) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      drag.mode = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'swipe' : 'scroll';
      if (drag.mode === 'swipe') busy = true;
    }
    if (drag.mode !== 'swipe') return;
    var x = Math.max(-ACTS_W - 24, Math.min(0, drag.base + dx));
    drag.dx = dx;
    setX(drag.sw, x, false);
  });
  function endDrag(e, cancelled) {
    if (!drag) return;
    var d = drag; drag = null;
    if (d.mode !== 'swipe') return;
    var x = d.base + d.dx;
    if (!cancelled && x < -ACTS_W / 2) openIt(d.sw); else { if (openRow === d.sw) openRow = null; setX(d.sw, 0, true); busy = !!openRow; }
    d.sw.dataset.swiped = '1';
    setTimeout(function () { delete d.sw.dataset.swiped; }, 350);
  }
  document.addEventListener('pointerup', function (e) { endDrag(e, false); });
  document.addEventListener('pointercancel', function (e) { endDrag(e, true); });

  document.addEventListener('click', function (e) {
    var more = e.target.closest && e.target.closest('[data-more]');
    if (more) {
      e.preventDefault();
      var sw = more.closest('.dm-swipe');
      if (openRow === sw) closeRow(); else openIt(sw);
      return;
    }
    var sw2 = e.target.closest && e.target.closest('.dm-swipe');
    if (sw2 && sw2.dataset.swiped) { e.preventDefault(); return; }       // a swipe, not a tap
    if (sw2 && openRow === sw2 && !e.target.closest('.dm-acts')) { e.preventDefault(); closeRow(); return; }
    var btn = e.target.closest && e.target.closest('.dm-acts button');
    if (btn) { e.preventDefault(); act(btn.closest('.dm-swipe').dataset.sw, btn.dataset.act, btn); return; }
    if (openRow) closeRow();
  }, true);

  function act(id, what, btn) {
    var d = byId[id];
    if (!d) return;
    if (what === 'pin') {
      var p = pins(), i = p.indexOf(id);
      if (i >= 0) p.splice(i, 1); else p.push(id);
      savePins(p); hap('light'); closeRow(); draw();
    } else if (what === 'read') {
      if (!d.last || !d.last.id) { S.toast('Nothing to mark.'); closeRow(); return; }
      S.api('/.netlify/functions/group', { method: 'POST', body: { action: 'read', id: d.last.id, room: id } })
        .then(function () {
          d.unread = 0; hap('success'); closeRow(); draw(); writeCache(lastDms);
          window.dispatchEvent(new CustomEvent('chowaniec-chat-read', { detail: { room: id, id: d.last.id } }));
        })
        .catch(function (err) { S.toast(err.message, true); });
    } else if (what === 'mute') {
      if (d.mutedUntil) {
        post_mute(id, 'off', d);
        return;
      }
      var acts = btn.closest('.dm-acts');
      acts.innerHTML = '<button type="button" class="a-mute" data-mute="1h">1 hour</button><button type="button" class="a-mute" data-mute="8h">8 hours</button><button type="button" class="a-mute" data-mute="week">1 week</button>';
      acts.onclick = function (ev) {
        var b = ev.target.closest('[data-mute]');
        if (b) { ev.preventDefault(); ev.stopPropagation(); post_mute(id, b.dataset.mute, d); }
      };
    }
  }
  function post_mute(id, duration, d) {
    S.api('/.netlify/functions/group', { method: 'POST', body: { action: 'mute', room: id, duration: duration } })
      .then(function (data) {
        var until = (data.mutes || {})[id];
        if (until) d.mutedUntil = until; else delete d.mutedUntil;
        hap('light'); closeRow(); draw();
        S.toast(until ? 'Muted' : 'Unmuted');
      }).catch(function (err) { S.toast(err.message, true); });
  }
  // ---- press and hold a conversation: peek at its last messages, then Open / Pin / Mute / Mark read.
  // Keep the finger down and slide onto an action to choose it, or let go and tap.
  var IC_OPEN = svg('<path d="M7 17 17 7M8 7h9v9"/>', 18), IC_PIN2 = svg('<path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>', 18);
  var IC_MUTE2 = svg('<path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7M10.3 21a1.94 1.94 0 0 0 3.4 0M2 2l20 20"/>', 18);
  var IC_READ = svg('<path d="M18 6 7 17l-5-5M22 10l-7.5 7.5L13 16"/>', 18), IC_BELL = svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>', 18);
  var hold = null, peek = null, suppressTap = false;
  document.addEventListener('pointerdown', function (e) {
    if (e.button > 0 || peek) return;
    var rowEl = e.target.closest && e.target.closest('.dm-row');
    if (!rowEl || e.target.closest('[data-more]') || openRow) return;
    // one-to-one rows sit in a .dm-swipe; the group chats (added by /appnav.js) are plain links
    var sw = rowEl.closest('.dm-swipe') || rowEl;
    if (!sw.dataset.sw) {
      var room = /[?&]room=([^&]+)/.exec(rowEl.getAttribute('href') || '');
      if (!room) return;
      var gid = decodeURIComponent(room[1]), nameEl = rowEl.querySelector('.dm-name'), av = rowEl.querySelector('.dm-av');
      if (!byId[gid]) byId[gid] = { id: gid, name: nameEl ? nameEl.textContent : 'Group chat', group: true, avHtml: av ? av.outerHTML : '' };
      sw.dataset.sw = gid;
    }
    hold = { sw: sw, x: e.clientX, y: e.clientY, timer: setTimeout(function () { startPeek(sw, hold.x, hold.y); }, 430) };
    sw.classList.add('is-holding');
  });
  function dropHold() { if (hold) { clearTimeout(hold.timer); hold.sw.classList.remove('is-holding'); hold = null; } }
  document.addEventListener('pointermove', function (e) {
    if (hold && (Math.abs(e.clientX - hold.x) > 8 || Math.abs(e.clientY - hold.y) > 8)) dropHold();
    if (peek && peek.sliding && e.pointerType === 'mouse') hover(e.clientX, e.clientY);
  });
  document.addEventListener('pointerup', function () {
    dropHold();
    if (peek && peek.sliding) release();
  });
  document.addEventListener('pointercancel', function () { dropHold(); if (peek) peek.sliding = false; });
  // While the peek is up and the finger is still down, slide over the actions (and keep the page still).
  document.addEventListener('touchmove', function (e) {
    if (!peek) return;
    if (e.cancelable) e.preventDefault();
    if (peek.sliding) hover(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: false });
  document.addEventListener('touchend', function () {
    if (peek && peek.sliding) release();
  });
  document.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('.dm-row')) e.preventDefault(); });
  // Rows are links: without this, Android starts dragging the link and the slide onto an action is cut off.
  document.addEventListener('dragstart', function (e) { if (e.target.closest && e.target.closest('.dm-row')) e.preventDefault(); });
  document.addEventListener('click', function (e) {
    if (suppressTap && e.target.closest && e.target.closest('.dm-swipe')) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // The finger lifts after a hold: on an action, that picks it; anywhere else the peek stays up for tapping.
  function release() {
    peek.sliding = false;
    var b = peek.hot;
    if (b) { hap('medium'); peekAct(b.dataset.p, byId[peek.id], peek.el); }
    else peek.upAt = Date.now();
  }
  function hover(x, y) {
    var hit = null;
    peek.el.querySelectorAll('.dm-peek__acts button').forEach(function (b) {
      var r = b.getBoundingClientRect();
      if (x >= r.left - 12 && x <= r.right + 12 && y >= r.top && y < r.bottom) hit = b;
    });
    if (hit !== peek.hot) {
      if (peek.hot) peek.hot.classList.remove('hot');
      peek.hot = hit;
      if (hit) { hit.classList.add('hot'); hap('light'); }
    }
  }
  function peekBubbles(list, me) {
    return list.map(function (m) {
      var mine = m.user === me;
      var text = m.text || (m.image ? 'Photo' : m.voice ? 'Voice message' : m.video ? 'Video' : m.gif ? 'GIF' : '…');
      return '<div class="dm-peek__b' + (mine ? ' me' : '') + '">' + (mine ? '' : '<small>' + esc(m.onBehalfOf ? 'AI for ' + m.onBehalfOf : m.user) + '</small>') + esc(text.length > 220 ? text.slice(0, 220) + '…' : text) + '</div>';
    }).join('');
  }
  function startPeek(sw, x, y) {
    var id = sw.dataset.sw, d = byId[id];
    if (!hold || !d) return;
    hold.sw.classList.remove('is-holding');
    hold = null;
    busy = true; suppressTap = true;
    hap('medium');
    var me = (S.user() || {}).name;
    var pinned = pins().indexOf(id) >= 0;
    var el = document.createElement('div');
    el.className = 'dm-peek';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', d.name);
    el.innerHTML =
      '<a class="dm-peek__card" href="/group/?room=' + encodeURIComponent(id) + '">' +
        '<div class="dm-peek__head">' + (d.group ? d.avHtml : avatar(d)) + '<span>' + esc(d.name) + '</span></div>' +
        '<div class="dm-peek__msgs">' + (d.last ? peekBubbles([d.last], me) : '<p class="dm-peek__note">' + (d.group ? 'Loading…' : 'No messages yet. Say hello.') + '</p>') + '</div>' +
      '</a>' +
      '<div class="dm-peek__acts">' +
        '<button type="button" data-p="open"><span>Open chat</span>' + IC_OPEN + '</button>' +
        (d.group ? '' : '<button type="button" data-p="pin"><span>' + (pinned ? 'Unpin' : 'Pin to top') + '</span>' + IC_PIN2 + '</button>') +
        (d.mutedUntil ? '<button type="button" data-p="unmute"><span>Unmute</span>' + IC_BELL + '</button>'
          : '<button type="button" data-p="mute"><span>Mute…</span>' + IC_MUTE2 + '</button>') +
        (d.unread ? '<button type="button" data-p="read"><span>Mark read</span>' + IC_READ + '</button>' : '') +
      '</div>';
    document.body.appendChild(el);
    document.documentElement.style.overflow = 'hidden';
    peek = { el: el, id: id, sliding: true, hot: null };
    void el.offsetWidth;
    el.classList.add('on');
    // the full last few messages (without telling the chat you're looking at it)
    S.api('/.netlify/functions/group?room=' + encodeURIComponent(id) + '&peek=1').then(function (data) {
      if (!peek || peek.el !== el) return;
      var list = (data.messages || []).filter(function (m) { return !m.deleted && !m.system; }).slice(-6);
      el.querySelector('.dm-peek__msgs').innerHTML = list.length ? peekBubbles(list, me) : '<p class="dm-peek__note">No messages yet. Say hello.</p>';
    }).catch(function () {
      var n = el.querySelector('.dm-peek__note');
      if (n && d.group) n.textContent = 'Couldn’t load the messages. Tap to open the chat.';
    });
    el.addEventListener('click', function (e) {
      if (peek && peek.upAt && Date.now() - peek.upAt < 400) { e.preventDefault(); return; }   // the tap that ended the hold
      if (e.target === el) { e.preventDefault(); closePeek(); return; }
      var b = e.target.closest('[data-p]');
      if (!b) return;   // the card itself is a link to the chat
      e.preventDefault();
      peekAct(b.dataset.p, d, el);
    });
    document.addEventListener('keydown', escPeek);
  }
  function escPeek(e) { if (e.key === 'Escape') closePeek(); }
  function closePeek() {
    if (!peek) return;
    var el = peek.el; peek = null;
    el.classList.remove('on');
    document.removeEventListener('keydown', escPeek);
    document.documentElement.style.overflow = '';
    setTimeout(function () { el.remove(); }, 220);
    busy = false;
    setTimeout(function () { suppressTap = false; }, 350);
  }
  function peekAct(what, d, el) {
    var id = d.id;
    if (what === 'open') { location.href = '/group/?room=' + encodeURIComponent(id); return; }
    if (what === 'pin') {
      var p = pins(), i = p.indexOf(id);
      if (i >= 0) p.splice(i, 1); else p.push(id);
      savePins(p); hap('light'); closePeek(); draw();
      S.toast(i >= 0 ? 'Unpinned' : 'Pinned to the top');
      return;
    }
    if (what === 'read') {
      closePeek();
      if (!d.last || !d.last.id) return;
      S.api('/.netlify/functions/group', { method: 'POST', body: { action: 'read', id: d.last.id, room: id } })
        .then(function () {
          d.unread = 0; hap('success'); draw(); writeCache(lastDms);
          window.dispatchEvent(new CustomEvent('chowaniec-chat-read', { detail: { room: id, id: d.last.id } }));
        }).catch(function (err) { S.toast(err.message, true); });
      return;
    }
    if (what === 'unmute') { closePeek(); post_mute(id, 'off', d); return; }
    if (what === 'mute') {
      var acts = el.querySelector('.dm-peek__acts');
      acts.innerHTML = '<button type="button" data-p="m1h"><span>For 1 hour</span>' + IC_MUTE2 + '</button>' +
        '<button type="button" data-p="m8h"><span>For 8 hours</span>' + IC_MUTE2 + '</button>' +
        '<button type="button" data-p="mweek"><span>For 1 week</span>' + IC_MUTE2 + '</button>';
      if (peek) peek.hot = null;
      return;
    }
    if (/^m(1h|8h|week)$/.test(what)) { closePeek(); post_mute(id, what.slice(1), d); }
  }

  // Vacation accounts: "back" goes to the trip chat (they have no home page).
  function tripChat() {
    var u = S.user();
    if (!u || !u.limited) return;
    var back = document.querySelector('.ch-header__bar .ch-iconbtn');
    if (back) { back.href = '/group/?room=vacation'; back.setAttribute('aria-label', 'Back to the trip chat'); }
    document.querySelector('.ch-header__sub').textContent = 'The trip chat and your one-to-one conversations.';
  }

  S.whenSignedIn(function () {
    tripChat();
    var cached = readCache();
    if (cached && cached.dms.length) { lastDms = cached.dms; draw(); }
    load();
    window.ChowaniecRefresh = function () { closeRow(); return load(); };   // pull to refresh (/gestures.js)
    window.addEventListener('online', load);
    setInterval(function () { if (document.visibilityState === 'visible') load(); }, 8000);
  });
})();
