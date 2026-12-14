// Live editor for Chowaniec Notes: edit a note while it already looks finished.
// - Bold, italic, headings, lists, quotes, links and code are styled as you type; the Markdown marks (** _ # - > [ ])
//   stay visible but faint, so nothing is hidden or surprising.
// - Tables are real tables: tap a cell and type, with buttons to add or remove rows and columns.
// - Code blocks are edited in place. Diagrams stay pictures, with "Change with AI", "Edit code" and "Remove".
//   Raw Markdown is only ever shown by the page's "Show raw" switch.
// - Checkboxes tick in place. The AI can type into the note with its own cursor (see splice / rectAt / highlight).
// The <textarea> stays the one source of truth (saving, the AI and Live Notes all keep using it); this editor mirrors
// it both ways.
(function () {
  'use strict';

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const FENCE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;
  const TABLE_ROW = /^\s*\|/;
  const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  const DIAGRAM_LANGS = /^(diagram|chart|layout|seats|mermaid|countdown|agenda)$/i;

  // ---------- Inline styling (every source character stays as text, so caret maths is exact) ----------
  const mk = (s) => `<span class="mk">${esc(s)}</span>`;
  const INLINE = /(`+)([^`]+?)\1|\*\*(?=\S)([\s\S]+?)\*\*|__(?=\S)([\s\S]+?)__|~~(?=\S)([\s\S]+?)~~|\*(?=[^\s*])([^*]+?)\*|(^|[^\p{L}\p{N}_])_(?=[^\s_])([^_]+?)_(?![\p{L}\p{N}])|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<)]+)|(⏰\s*\d{4}-\d{2}-\d{2}[ T]\d{1,2}:\d{2})|\[\[([^\]\n]{1,120})\]\]|(^|[^\p{L}\p{N}_@])(@[\p{L}][\p{L}\p{N}_-]*)/u;

  // "⏰ 2026-12-19 08:00" -> "Reminder: Sat, Dec 19, 8:00 AM" (shown when you hover or long-press it).
  function whenTitle(token) {
    const m = token.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/);
    if (!m) return '';
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    return '⏰ ' + d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/, (\d+:)/, ' · $1');
  }

  function inline(s) {
    let out = '';
    let rest = s;
    for (let guard = 0; rest && guard < 500; guard++) {
      const m = rest.match(INLINE);
      if (!m) { out += esc(rest); break; }
      out += esc(rest.slice(0, m.index));
      if (m[1]) out += mk(m[1]) + `<code>${esc(m[2])}</code>` + mk(m[1]);
      else if (m[3] != null) out += mk('**') + `<strong>${inline(m[3])}</strong>` + mk('**');
      else if (m[4] != null) out += mk('__') + `<strong>${inline(m[4])}</strong>` + mk('__');
      else if (m[5] != null) out += mk('~~') + `<s>${inline(m[5])}</s>` + mk('~~');
      else if (m[6] != null) out += mk('*') + `<em>${inline(m[6])}</em>` + mk('*');
      else if (m[8] != null) out += esc(m[7]) + mk('_') + `<em>${inline(m[8])}</em>` + mk('_');
      else if (m[9] != null) out += mk('[') + `<a class="lv-a" data-href="${esc(m[10])}">${inline(m[9])}</a>` + mk('](' + m[10] + ')');
      else if (m[11] != null) out += `<a class="lv-a" data-href="${esc(m[11])}">${esc(m[11])}</a>`;
      else if (m[12] != null) out += `<span class="lv-when" data-label="${esc(whenTitle(m[12]))}" title="Tap to change the reminder">${esc(m[12])}</span>`;
      else if (m[13] != null) out += mk('[[') + `<span class="lv-notelink" data-title="${esc(m[13])}">${esc(m[13])}</span>` + mk(']]');
      else if (m[15] != null) out += esc(m[14]) + `<span class="lv-at">${esc(m[15])}</span>`;
      rest = rest.slice(m.index + m[0].length);
    }
    return out;
  }

  // One source line -> { cls, html, plain }
  function styleLine(line) {
    if (!line) return { cls: '', html: '<br>', plain: true };
    let m = line.match(/^(#{1,6})(\s+)(.*)$/);
    if (m) return { cls: 'lv-h' + m[1].length, html: mk(m[1] + m[2]) + inline(m[3]) };
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) return { cls: 'lv-hr', html: mk(line) };
    m = line.match(/^(\s*(?:>\s?)+)(.*)$/);
    if (m) return { cls: 'lv-quote', html: mk(m[1]) + inline(m[2]) };
    m = line.match(/^(\s*)([-*+]|\d{1,3}[.)])(\s+)(?:(\[)([ xX])(\])(\s?))?(.*)$/);
    if (m) {
      const depth = Math.min(4, Math.floor(m[1].replace(/\t/g, '  ').length / 2));
      let html = (m[1] ? mk(m[1]) : '') + `<span class="mk lv-bullet">${esc(m[2])}</span>` + esc(m[3]);
      let cls = 'lv-li lv-d' + depth;
      if (m[4]) {
        const done = m[5] !== ' ';
        const col = m[1].length + m[2].length + m[3].length;
        html += `<span class="lv-cb${done ? ' on' : ''}" data-col="${col}">${esc(m[4] + m[5] + m[6])}</span>` + esc(m[7]);
        if (done) cls += ' lv-done';
      }
      return { cls, html: html + inline(m[8]) };
    }
    const html = inline(line);
    return { cls: '', html, plain: html === esc(line) };
  }

  // ---------- Blocks ----------
  function parse(src) {
    const lines = src.split('\n');
    const items = [];               // { kind: 'line'|'block', start, lines, type?: 'table'|'code'|'diagram', lang? }
    let off = 0;
    for (let i = 0; i < lines.length;) {
      const f = lines[i].match(FENCE);
      if (f) {
        let j = i + 1;
        const close = new RegExp('^\\s{0,3}' + (f[1][0] === '`' ? '`' : '~') + '{' + f[1].length + ',}\\s*$');
        while (j < lines.length && !close.test(lines[j])) j++;
        if (j < lines.length) {
          const block = lines.slice(i, j + 1);
          const lang = f[2].trim().split(/\s+/)[0] || '';
          items.push({ kind: 'block', start: off, lines: block, type: DIAGRAM_LANGS.test(lang) ? 'diagram' : 'code', lang });
          off += block.join('\n').length + 1;
          i = j + 1;
          continue;
        }
      }
      if (TABLE_ROW.test(lines[i]) && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-')) {
        let j = i + 2;
        while (j < lines.length && TABLE_ROW.test(lines[j])) j++;
        const block = lines.slice(i, j);
        items.push({ kind: 'block', start: off, lines: block, type: 'table' });
        off += block.join('\n').length + 1;
        i = j;
        continue;
      }
      items.push({ kind: 'line', start: off, lines: [lines[i]] });
      off += lines[i].length + 1;
      i++;
    }
    return items;
  }
  const itemLen = (it) => it.lines.join('\n').length;

  // Tables <-> cells
  function splitRow(line) {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    const cells = [];
    let cur = '';
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
      if (s[i] === '|') { cells.push(cur.trim()); cur = ''; continue; }
      cur += s[i];
    }
    cells.push(cur.trim());
    return cells;
  }
  function parseTable(lines) {
    const header = splitRow(lines[0]);
    const aligns = splitRow(lines[1]);
    const rows = lines.slice(2).map(splitRow);
    const n = Math.max(header.length, ...rows.map((r) => r.length));
    const pad = (r) => r.concat(Array(Math.max(0, n - r.length)).fill(''));
    return { header: pad(header), aligns: aligns.concat(Array(Math.max(0, n - aligns.length)).fill('---')).slice(0, n), rows: rows.map(pad) };
  }
  function tableText(t) {
    const cell = (c) => String(c).replace(/\n/g, ' ').replace(/\|/g, '\\|');
    const row = (r) => '| ' + r.map(cell).join(' | ') + ' |';
    return [row(t.header), '| ' + t.aligns.map((a) => (/^:?-{2,}:?$/.test(a) ? a : '---')).join(' | ') + ' |', ...t.rows.map(row)].join('\n');
  }

  function create({ textarea, host, renderBlock, canToggle, onShortcut, onBlockAction }) {
    const el = document.createElement('div');
    el.className = 'lv';
    el.setAttribute('role', 'textbox');
    el.setAttribute('aria-multiline', 'true');
    el.setAttribute('aria-label', 'Note');
    el.spellcheck = true;
    el.contentEditable = 'true';
    host.appendChild(el);

    let src = textarea.value;
    let items = [];
    let composing = false;
    let selfWrite = false;
    let readOnly = false;
    let locked = false;
    let lastCaret = null;
    const undo = [], redo = [];
    let lastPush = 0;
    const editable = () => !readOnly && !locked;

    // Keep the textarea's own value property, but hear every change made to it from code.
    const proto = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    Object.defineProperty(textarea, 'value', {
      configurable: true,
      get() { return proto.get.call(this); },
      set(v) { proto.set.call(this, v); if (!selfWrite) queueMicrotask(fromTextarea); }
    });
    textarea.addEventListener('input', () => { if (!selfWrite) fromTextarea(); });

    function fromTextarea() {
      const v = textarea.value;
      if (v === src) return;
      const focused = document.activeElement === el;
      const caret = focused ? getCaret() : null;
      src = v;
      render();
      if (caret) setCaret(Math.min(caret.start, src.length), Math.min(caret.end, src.length));
    }

    function toTextarea() {
      selfWrite = true;
      proto.set.call(textarea, src);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      selfWrite = false;
    }

    // ---------- Block widgets ----------
    function cellHtml(text) { return text ? inline(text) : '<br>'; }
    function buildTable(text) {
      const t = parseTable(text.split('\n'));
      const ce = editable() ? 'true' : 'false';
      const cell = (tag, c, r, i) => `<${tag} contenteditable="${ce}" spellcheck="true" data-r="${r}" data-c="${i}">${cellHtml(c)}</${tag}>`;
      return `<div class="table-wrap"><table><thead><tr>${t.header.map((c, i) => cell('th', c, 0, i)).join('')}</tr></thead>` +
        `<tbody>${t.rows.map((r, ri) => `<tr>${r.map((c, i) => cell('td', c, ri + 1, i)).join('')}</tr>`).join('')}</tbody></table></div>` +
        (editable() ? `<div class="lv-bar" contenteditable="false">
          <button type="button" data-t="row">+ Row</button><button type="button" data-t="col">+ Column</button>
          <button type="button" data-t="delrow">− Row</button><button type="button" data-t="delcol">− Column</button>
          <button type="button" data-t="sort">Sort</button><button type="button" data-t="total">Totals</button><button type="button" data-t="aifill">AI fill</button>
          <button type="button" data-t="remove" class="lv-danger">Delete table</button></div>` : '');
    }
    function buildBlock(it, text) {
      const d = document.createElement('div');
      d.contentEditable = 'false';
      d._lvType = it.type;
      if (it.type === 'table') {
        d.className = 'lv-blk lv-tblk md-preview';
        d.innerHTML = buildTable(text);
      } else if (it.type === 'code') {
        d.className = 'lv-blk lv-cblk md-preview';
        const body = it.lines.slice(1, -1).join('\n');
        d.innerHTML = `<pre><code contenteditable="${editable() ? 'plaintext-only' : 'false'}" spellcheck="false"></code></pre>`;
        d.querySelector('code').textContent = body;
        if (it.lang) d.insertAdjacentHTML('afterbegin', `<span class="lv-lang">${esc(it.lang)}</span>`);
      } else {
        d.className = 'lv-blk lv-dblk';
        const inner = document.createElement('div');
        renderBlock(inner, text);
        d.appendChild(inner);
        if (editable()) {
          d.insertAdjacentHTML('beforeend', `<div class="lv-bar">
            <button type="button" data-t="ai">Change with AI</button><button type="button" data-t="raw">Edit code</button>
            <button type="button" data-t="remove" class="lv-danger">Remove</button></div>`);
        }
      }
      return d;
    }

    // ---------- Rendering with node reuse (unchanged lines and pictures are not rebuilt) ----------
    function render() {
      items = parse(src);
      const pool = new Map();
      const taken = new Set();
      const mode = editable() ? 'e' : 'r';
      [...el.childNodes].forEach((n) => {
        // A line the browser just edited no longer matches what it was built from: only reuse untouched ones.
        if (n.nodeType !== 1 || (n._lvSrc == null && lineText(n) !== n._lvText)) n._lvKey = '';
        const k = n._lvKey || '';
        if (!pool.has(k)) pool.set(k, []);
        pool.get(k).push(n);
      });
      const plainPool = [...el.childNodes].filter((n) => n.nodeType === 1 && n._lvPlain);
      const take = (key, build, plainText) => {
        const list = (key && pool.get(key)) || [];
        while (list.length) { const n = list.shift(); if (!taken.has(n)) { taken.add(n); return n; } }
        if (plainText != null) {                  // typing plain text: keep the very same node under the caret
          const idx = plainPool.findIndex((n) => !taken.has(n) && lineText(n) === plainText && [...n.children].every((c) => c.tagName === 'BR'));
          if (idx >= 0) { const n = plainPool.splice(idx, 1)[0]; n._lvKey = key; taken.add(n); return n; }
        }
        const n = build();
        n._lvKey = key;
        taken.add(n);
        return n;
      };
      const nodes = [];
      items.forEach((it) => {
        if (it.kind === 'block') {
          const text = it.lines.join('\n');
          const n = take(`B|${mode}|${text}`, () => buildBlock(it, text));
          n._lvSrc = text;
          nodes.push(n);
          return;
        }
        const line = it.lines[0];
        const st = styleLine(line);
        const cls = 'lv-ln ' + st.cls;
        const key = 'L|' + cls + '|' + st.html;
        const n = take(key, () => {
          const d = document.createElement('div');
          d.className = cls;
          d.innerHTML = st.html;
          return d;
        }, st.plain ? line : null);
        if (n.className !== cls) n.className = cls;
        n._lvPlain = !!st.plain;
        n._lvText = line;
        n._lvSrc = null;
        nodes.push(n);
      });
      nodes.forEach((n, i) => { if (el.childNodes[i] !== n) el.insertBefore(n, el.childNodes[i] || null); });
      [...el.childNodes].slice(nodes.length).forEach((n) => n.remove());
      if (!el.childNodes.length) { const d = document.createElement('div'); d.className = 'lv-ln'; d.innerHTML = '<br>'; el.appendChild(d); }
    }

    // ---------- Reading the DOM back ----------
    const lineText = (n) => (n.nodeType === 3 ? n.nodeValue : n._lvSrc != null ? n._lvSrc : n.textContent).replace(/ /g, ' ').replace(/​/g, '');
    function serialize() {
      const out = [];
      el.childNodes.forEach((n) => {
        if (n.nodeType === 1 && n._lvSrc == null && n.querySelector('div')) n.childNodes.forEach((c) => out.push(lineText(c)));
        else out.push(lineText(n));
      });
      return out.join('\n');
    }
    function topChild(node) {
      while (node && node.parentNode !== el) node = node.parentNode;
      return node;
    }
    const childStart = (child) => {
      let o = 0;
      for (const c of el.childNodes) { if (c === child) break; o += lineText(c).length + 1; }
      return o;
    };
    function offsetOf(node, offset) {
      if (node === el) {
        let o = 0;
        for (let i = 0; i < offset && i < el.childNodes.length; i++) o += lineText(el.childNodes[i]).length + 1;
        return Math.max(0, Math.min(o, src.length));
      }
      const top = topChild(node);
      if (!top) return null;
      const o = childStart(top);
      if (top._lvSrc != null) return o;
      const r = document.createRange();
      r.setStart(top, 0);
      try { r.setEnd(node, offset); } catch (e) { return o; }
      return o + r.toString().replace(/​/g, '').length;
    }
    function getCaret() {
      const s = window.getSelection();
      if (!s || !s.rangeCount || !el.contains(s.anchorNode)) return null;
      if (s.anchorNode && s.anchorNode.parentElement && s.anchorNode.parentElement.closest('.lv-blk')) return null;
      const a = offsetOf(s.anchorNode, s.anchorOffset), f = offsetOf(s.focusNode, s.focusOffset);
      if (a == null || f == null) return null;
      return { start: Math.min(a, f), end: Math.max(a, f) };
    }
    function pointAt(pos) {
      let o = 0;
      for (const c of el.childNodes) {
        const len = lineText(c).length;
        if (pos <= o + len) {
          if (c._lvSrc != null) return { node: el, offset: [...el.childNodes].indexOf(c) + (pos > o ? 1 : 0) };
          let left = pos - o;
          const walker = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
          let t, last = null;
          while ((t = walker.nextNode())) {
            last = t;
            if (left <= t.nodeValue.length) return { node: t, offset: left };
            left -= t.nodeValue.length;
          }
          return last ? { node: last, offset: last.nodeValue.length } : { node: c, offset: 0 };
        }
        o += len + 1;
      }
      const lastChild = el.lastChild;
      return { node: lastChild || el, offset: lastChild ? lastChild.childNodes.length : 0 };
    }
    function setCaret(start, end) {
      const s = window.getSelection();
      if (!s) return;
      const a = pointAt(start), b = end != null && end !== start ? pointAt(end) : a;
      try { s.setBaseAndExtent(a.node, a.offset, b.node, b.offset); } catch (e) { /* ignore */ }
      lastCaret = { start, end: end == null ? start : end };
    }

    // ---------- Editing ----------
    function remember(force) {
      const now = Date.now();
      if (force || now - lastPush > 900 || !undo.length) undo.push({ src, caret: lastCaret });
      if (undo.length > 200) undo.shift();
      lastPush = now;
      redo.length = 0;
    }
    function edit(start, end, text, caretAfter) {
      remember(true);
      src = src.slice(0, start) + text + src.slice(end);
      toTextarea();
      const c = caretAfter == null ? start + text.length : caretAfter;
      render();
      el.focus({ preventScroll: true });
      setCaret(c);
      lastPush = 0;
    }
    function history(from, to) {
      if (!from.length) return;
      to.push({ src, caret: getCaret() || lastCaret });
      const snap = from.pop();
      src = snap.src;
      toTextarea();
      const c = snap.caret ? Math.min(snap.caret.start, src.length) : src.length;
      render();
      setCaret(c);
    }

    function newline() {
      const c = getCaret();
      if (!c) return;
      const lineStart = src.lastIndexOf('\n', c.start - 1) + 1;
      const lineEnd = src.indexOf('\n', c.start) === -1 ? src.length : src.indexOf('\n', c.start);
      const line = src.slice(lineStart, lineEnd);
      const m = line.match(/^(\s*)([-*+]|(\d{1,3})([.)]))(\s+)(\[[ xX]\]\s+)?/);
      if (m && c.start === c.end && c.start >= lineStart + m[0].length) {
        if (line.slice(m[0].length).trim() === '' && c.start === lineStart + line.length) return edit(lineStart, lineEnd, '', lineStart);
        const bullet = m[3] ? String(Number(m[3]) + 1) + m[4] : m[2];
        return edit(c.start, c.end, '\n' + m[1] + bullet + m[5] + (m[6] ? '[ ] ' : ''));
      }
      const q = line.match(/^(\s*(?:>\s?)+)/);
      if (q && c.start === c.end && line.slice(q[0].length).trim()) return edit(c.start, c.end, '\n' + q[1]);
      edit(c.start, c.end, '\n');
    }

    // ---------- Editing inside a table cell or a code block ----------
    function blockOf(node) { const b = node && node.nodeType === 1 ? node.closest('.lv-blk') : node && node.parentElement && node.parentElement.closest('.lv-blk'); return b && b.parentNode === el ? b : null; }
    function setBlockText(blk, text, rebuild) {
      const start = childStart(blk);
      const old = blk._lvSrc;
      if (old === text) return;
      if (rebuild || Date.now() - lastPush > 900) undo.push({ src, caret: lastCaret });   // row/column changes are their own undo step
      lastPush = rebuild ? 0 : Date.now();
      redo.length = 0;
      src = src.slice(0, start) + text + src.slice(start + old.length);
      blk._lvSrc = text;
      blk._lvKey = rebuild ? '' : `B|${editable() ? 'e' : 'r'}|${text}`;   // a new shape (rows/columns) is drawn fresh
      toTextarea();
      if (rebuild) render(); else items = parse(src);
    }
    function readTable(blk) {
      const t = parseTable(blk._lvSrc.split('\n'));
      blk.querySelectorAll('[data-r]').forEach((cell) => {
        const r = Number(cell.dataset.r), c = Number(cell.dataset.c), v = cell.textContent.replace(/ /g, ' ').replace(/\n/g, ' ');
        if (r === 0) t.header[c] = v; else if (t.rows[r - 1]) t.rows[r - 1][c] = v;
      });
      return t;
    }
    function caretIn(node) {
      const s = window.getSelection();
      if (!s.rangeCount || !node.contains(s.focusNode)) return null;
      const r = document.createRange();
      r.setStart(node, 0);
      r.setEnd(s.focusNode, s.focusOffset);
      return r.toString().length;
    }
    function caretTo(node, pos) {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      let t, left = pos, last = null;
      while ((t = walker.nextNode())) {
        last = t;
        if (left <= t.nodeValue.length) { window.getSelection().collapse(t, left); return; }
        left -= t.nodeValue.length;
      }
      if (last) window.getSelection().collapse(last, last.nodeValue.length);
      else window.getSelection().collapse(node, 0);
    }
    function restyleCell(cell) {
      const at = caretIn(cell);
      const html = cellHtml(cell.textContent);
      if (cell.innerHTML !== html) { cell.innerHTML = html; if (at != null) caretTo(cell, at); }
    }
    function focusCell(blk, r, c, atEnd) {
      const cell = blk.querySelector(`[data-r="${r}"][data-c="${c}"]`);
      if (!cell) return;
      cell.focus();
      caretTo(cell, atEnd ? cell.textContent.length : 0);
    }
    function tableOp(blk, op, cell) {
      const t = readTable(blk);
      const n = t.header.length;
      let r = cell ? Number(cell.dataset.r) : t.rows.length, c = cell ? Number(cell.dataset.c) : 0;
      if (op === 'row') { t.rows.splice(r, 0, Array(n).fill('')); r += 1; }
      else if (op === 'col') { c += 1; t.header.splice(c, 0, ''); t.aligns.splice(c, 0, '---'); t.rows.forEach((row) => row.splice(c, 0, '')); }
      else if (op === 'delrow') { if (r === 0 || !t.rows.length) return; t.rows.splice(r - 1, 1); r = Math.min(r, t.rows.length); }
      else if (op === 'delcol') { if (n <= 1) return; t.header.splice(c, 1); t.aligns.splice(c, 1); t.rows.forEach((row) => row.splice(c, 1)); c = Math.min(c, n - 2); }
      else if (op === 'sort' || op === 'total') {
        const isTotal = (row) => /^\**\s*totals?\s*\**$/i.test(String(row[0] || ''));
        const body = t.rows.filter((row) => !isTotal(row));
        const numOf = (v) => { const m = String(v).replace(/[,\s$€£zł%]/gi, '').match(/^-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
        if (op === 'sort') {
          const dir = blk._lvSortCol === c && blk._lvSortDir === 1 ? -1 : 1;
          blk._lvSortCol = c; blk._lvSortDir = dir;
          body.sort((a, b) => {
            const x = numOf(a[c]), y = numOf(b[c]);
            if (x != null && y != null) return (x - y) * dir;
            return String(a[c]).localeCompare(String(b[c]), undefined, { numeric: true, sensitivity: 'base' }) * dir;
          });
        }
        const sums = t.header.map((_, i) => {
          if (i === 0) return '**Total**';
          const vals = body.map((row) => numOf(row[i])).filter((v) => v != null);
          return vals.length && vals.length >= body.filter((row) => String(row[i]).trim()).length ? String(Math.round(vals.reduce((a, b) => a + b, 0) * 100) / 100) : '';
        });
        const hadTotal = t.rows.some(isTotal);
        t.rows = body.concat(op === 'total' || hadTotal ? [sums] : []);
        r = Math.min(r, t.rows.length);
      } else if (op === 'aifill') {
        if (onBlockAction) onBlockAction('aifill', { start: childStart(blk), end: childStart(blk) + blk._lvSrc.length, text: blk._lvSrc, column: t.header[c] || '' });
        return;
      }
      const start = childStart(blk);
      setBlockText(blk, tableText(t), true);
      const fresh = [...el.childNodes].find((x) => x._lvSrc != null && childStart(x) === start);
      if (fresh) focusCell(fresh, r, c);
    }
    function removeBlock(blk) {
      const start = childStart(blk);
      let end = start + blk._lvSrc.length;
      if (src[end] === '\n') end++;
      if (src[end] === '\n' && (start === 0 || src[start - 1] === '\n')) end++;
      edit(start, end, '', start);
    }

    el.addEventListener('beforeinput', (e) => {
      if (!editable()) { e.preventDefault(); return; }
      const t = e.inputType;
      if (t.startsWith('format')) { e.preventDefault(); return; }
      const blk = blockOf(e.target);
      if (blk) {
        const cell = e.target.closest && e.target.closest('[data-r]');
        if (t === 'insertParagraph' || t === 'insertLineBreak') {
          e.preventDefault();
          if (cell) {
            const r = Number(cell.dataset.r), c = Number(cell.dataset.c);
            if (!blk.querySelector(`[data-r="${r + 1}"]`)) tableOp(blk, 'row', blk.querySelector(`[data-r="${r}"][data-c="0"]`));
            else focusCell(blk, r + 1, c);
          } else document.execCommand('insertText', false, '\n');
          return;
        }
        if ((t === 'insertFromPaste' || t === 'insertFromDrop') && cell) {
          e.preventDefault();
          const text = (e.dataTransfer && e.dataTransfer.getData('text/plain')) || '';
          document.execCommand('insertText', false, text.replace(/\s*\n\s*/g, ' '));
        }
        if (t === 'historyUndo' || t === 'historyRedo') { e.preventDefault(); history(t === 'historyUndo' ? undo : redo, t === 'historyUndo' ? redo : undo); }
        return;
      }
      if (t === 'insertParagraph' || t === 'insertLineBreak') { e.preventDefault(); newline(); return; }
      if (t === 'insertFromPaste' || t === 'insertFromDrop') {
        const text = e.dataTransfer && e.dataTransfer.getData('text/plain');
        e.preventDefault();
        const c = getCaret();
        if (c && text != null) edit(c.start, c.end, text.replace(/\r\n?/g, '\n'));
        return;
      }
      if (t === 'historyUndo') { e.preventDefault(); history(undo, redo); return; }
      if (t === 'historyRedo') { e.preventDefault(); history(redo, undo); return; }
      const c = getCaret();
      if (!c) return;
      // A selection that covers a table or diagram: do it on the text ourselves.
      const crosses = items.some((it) => it.kind === 'block' && c.start <= it.start + itemLen(it) && c.end >= it.start && c.end !== c.start);
      if (crosses && (t.startsWith('delete') || t.startsWith('insert'))) {
        e.preventDefault();
        edit(c.start, c.end, t.startsWith('insert') ? (e.data || '') : '');
        return;
      }
      if (c.start === c.end && (t === 'deleteContentBackward' || t === 'deleteContentForward')) {
        const s = window.getSelection();
        const line = topChild(s.focusNode);
        const back = t === 'deleteContentBackward';
        const nextTo = line && (back ? line.previousSibling : line.nextSibling);
        const atEdge = back ? c.start === childStart(line) : c.start === childStart(line) + lineText(line).length;
        if (nextTo && nextTo._lvSrc != null && atEdge) {
          e.preventDefault();                                    // never merge text into a table or diagram
          if (!lineText(line)) { const ls = childStart(line); edit(back ? ls - 1 : ls, back ? ls : ls + 1, '', back ? ls - 1 : ls); }
        }
      }
    });

    el.addEventListener('input', (e) => {
      const blk = blockOf(e.target);
      if (blk) {
        if (blk._lvType === 'table') {
          setBlockText(blk, tableText(readTable(blk)));
          const cell = e.target.closest('[data-r]');
          if (cell && !composing && !e.isComposing) restyleCell(cell);
        } else if (blk._lvType === 'code') {
          const lines = blk._lvSrc.split('\n');
          setBlockText(blk, [lines[0], blk.querySelector('code').textContent, lines[lines.length - 1]].join('\n'));
        }
        return;
      }
      const next = serialize();
      if (next !== src) {
        if (Date.now() - lastPush > 900) undo.push({ src, caret: lastCaret });
        lastPush = Date.now();
        redo.length = 0;
        src = next;
        toTextarea();
      }
      if (composing || e.isComposing) return;
      const c = getCaret();
      render();
      if (c) setCaret(c.start, c.end);
    });
    el.addEventListener('compositionstart', () => { composing = true; });
    el.addEventListener('compositionend', (e) => {
      composing = false;
      const blk = blockOf(e.target);
      if (blk) { const cell = e.target.closest && e.target.closest('[data-r]'); if (cell) restyleCell(cell); return; }
      const next = serialize();
      if (next !== src) { src = next; toTextarea(); }
      const c = getCaret();
      render();
      if (c) setCaret(c.start, c.end);
    });

    el.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); history(e.shiftKey ? redo : undo, e.shiftKey ? undo : redo); return; }
      if (mod && !e.altKey && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); history(redo, undo); return; }
      if (mod && !e.altKey && !e.shiftKey && /^[biu]$/i.test(e.key)) {
        e.preventDefault();
        if (onShortcut && editable() && !blockOf(e.target)) onShortcut(e.key.toLowerCase() === 'b' ? 'bold' : e.key.toLowerCase() === 'i' ? 'italic' : '');
        return;
      }
      const blk = blockOf(e.target);
      if (blk) {
        const cell = e.target.closest && e.target.closest('[data-r]');
        if (cell && e.key === 'Tab') {
          e.preventDefault();
          const cells = [...blk.querySelectorAll('[data-r]')];
          const i = cells.indexOf(cell) + (e.shiftKey ? -1 : 1);
          if (i >= cells.length) tableOp(blk, 'row', blk.querySelector(`[data-r="${cell.dataset.r}"][data-c="0"]`));
          else if (i >= 0) { cells[i].focus(); caretTo(cells[i], cells[i].textContent.length); }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          leaveBlock(blk, true);
        }
        return;
      }
      if (e.key === 'Tab' && !mod && !e.altKey && editable()) {
        e.preventDefault();
        const c = getCaret();
        if (!c) return;
        const ls = src.lastIndexOf('\n', c.start - 1) + 1;
        if (e.shiftKey) { if (src.startsWith('  ', ls)) edit(ls, ls + 2, '', Math.max(ls, c.start - 2)); }
        else if (/^\s*([-*+]|\d+[.)])\s/.test(src.slice(ls))) edit(ls, ls, '  ', c.start + 2);
        else edit(c.start, c.end, '  ');
        return;
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.shiftKey && !mod) {
        const s = window.getSelection();
        const top = s && s.focusNode ? topChild(s.focusNode) : null;
        const down = e.key === 'ArrowDown';
        let sib = top && (down ? top.nextSibling : top.previousSibling);
        if (sib && sib._lvSrc != null) {
          e.preventDefault();
          if (sib._lvType === 'table' || sib._lvType === 'code') {
            const target = sib._lvType === 'table' ? sib.querySelector(down ? '[data-r="0"][data-c="0"]' : 'tbody tr:last-child [data-r]') || sib.querySelector('[data-r]') : sib.querySelector('code');
            if (target) { target.focus(); caretTo(target, down ? 0 : target.textContent.length); }
            return;
          }
          while (sib && sib._lvSrc != null) sib = down ? sib.nextSibling : sib.previousSibling;
          if (sib) setCaret(down ? childStart(sib) : childStart(sib) + lineText(sib).length);
        }
      }
    });
    // Leave a table or code block: put the caret on the line after (or before) it, making one if needed.
    function leaveBlock(blk, after) {
      const start = childStart(blk);
      const end = start + blk._lvSrc.length;
      el.focus({ preventScroll: true });
      if (after) {
        if (end >= src.length) edit(src.length, src.length, '\n');
        else setCaret(end + 1);
      } else if (start === 0) edit(0, 0, '\n', 0);
      else setCaret(start - 1);
    }

    el.addEventListener('mousedown', (e) => {
      const btn = e.target.closest('.lv-bar button');
      if (btn) {
        e.preventDefault();
        const blk = btn.closest('.lv-blk');
        const t = btn.dataset.t;
        if (t === 'remove') return removeBlock(blk);
        if (blk._lvType === 'table') {
          const s = window.getSelection();
          const cell = s.focusNode && blk.contains(s.focusNode) ? (s.focusNode.nodeType === 1 ? s.focusNode : s.focusNode.parentElement).closest('[data-r]') : blk._lvLastCell;
          return tableOp(blk, t, cell && blk.contains(cell) ? cell : null);
        }
        const start = childStart(blk);
        if (onBlockAction) onBlockAction(t, { start, end: start + blk._lvSrc.length, text: blk._lvSrc });
        return;
      }
      const cb = e.target.closest('.lv-cb');
      if (cb) {
        e.preventDefault();
        if (!editable() && !(canToggle && canToggle())) return;
        const line = topChild(cb);
        const at = childStart(line) + Number(cb.dataset.col) + 1;
        const ch = src[at];
        if (ch !== ' ' && ch !== 'x' && ch !== 'X') return;
        const keep = getCaret();
        remember(true);
        src = src.slice(0, at) + (ch === ' ' ? 'x' : ' ') + src.slice(at + 1);
        toTextarea();
        render();
        if (keep && document.activeElement === el) setCaret(keep.start, keep.end);
        return;
      }
      const when = e.target.closest('.lv-when');
      if (when && editable() && onBlockAction) {
        e.preventDefault();
        const line = topChild(when);
        const start = childStart(line);
        onBlockAction('remind', { start, end: start + lineText(line).length, text: lineText(line) });
        return;
      }
      const link = e.target.closest('.lv-a');
      if (link && (e.ctrlKey || e.metaKey)) { e.preventDefault(); window.open(link.dataset.href, '_blank', 'noopener'); return; }
      const dblk = e.target.closest('.lv-dblk');
      if (dblk) {
        if (e.target.closest('a, .dg-interactive button, .dg-drag')) return;
        e.preventDefault();
        el.querySelectorAll('.lv-sel').forEach((x) => { if (x !== dblk) x.classList.remove('lv-sel'); });
        dblk.classList.toggle('lv-sel');
        return;
      }
      el.querySelectorAll('.lv-sel').forEach((x) => x.classList.remove('lv-sel'));
      // Tapping the empty space below a final table/diagram (or above a first one) makes a line to type on.
      if (e.target === el && editable()) {
        const first = el.firstChild, last = el.lastChild;
        if (last && last._lvSrc != null && e.clientY > last.getBoundingClientRect().bottom) { e.preventDefault(); edit(src.length, src.length, '\n'); }
        else if (first && first._lvSrc != null && e.clientY < first.getBoundingClientRect().top) { e.preventDefault(); edit(0, 0, '\n', 0); }
      }
    });
    // A seat chart or layout was edited by dragging: write its new JSON back into the note (one undo step).
    el.addEventListener('dg-change', (e) => {
      const blk = blockOf(e.target);
      if (!blk || !editable()) return;
      const lines = blk._lvSrc.split('\n');
      setBlockText(blk, [lines[0], JSON.stringify(e.detail.spec), lines[lines.length - 1]].join('\n'), true);
    });
    el.addEventListener('focusin', (e) => { const cell = e.target.closest && e.target.closest('[data-r]'); if (cell) { const b = blockOf(cell); if (b) b._lvLastCell = cell; } });

    document.addEventListener('selectionchange', () => {
      if (!el.contains(document.activeElement) && document.activeElement !== el) return;
      const c = getCaret();
      if (c) lastCaret = c;
    });

    render();

    // ---------- For the AI: type into the note with a visible cursor ----------
    const hl = (typeof Highlight === 'function' && window.CSS && CSS.highlights) ? CSS.highlights : null;
    function rangeFor(start, end) {
      const a = pointAt(start), b = pointAt(end);
      const r = document.createRange();
      try { r.setStart(a.node, a.offset); r.setEnd(b.node, b.offset); } catch (e) { return null; }
      return r;
    }

    return {
      el,
      caret: () => getCaret() || lastCaret,
      focusAt(start, end) { src = textarea.value; el.focus({ preventScroll: true }); render(); setCaret(start, end); },
      setReadOnly(v) {
        if (readOnly === !!v) return;
        readOnly = !!v;
        el.contentEditable = editable() ? 'true' : 'false';
        el.classList.toggle('lv-readonly', readOnly);
        el.innerHTML = '';
        render();
      },
      // While the AI types, the person can watch but not type.
      setLocked(v) {
        locked = !!v;
        el.contentEditable = editable() ? 'true' : 'false';
        el.classList.toggle('lv-ai', locked);
      },
      refresh() { src = textarea.value; render(); },
      remember: () => remember(true),
      text: () => src,
      // Change the text without moving the person's caret (used by the AI typing).
      splice(start, end, text) {
        src = src.slice(0, start) + text + src.slice(end);
        toTextarea();
        render();
      },
      // Where a text offset is on screen (for the AI cursor).
      rectAt(pos) {
        const p = pointAt(Math.max(0, Math.min(pos, src.length)));
        const r = document.createRange();
        try { r.setStart(p.node, p.offset); r.collapse(true); } catch (e) { return null; }
        let rect = r.getClientRects()[0];
        if (!rect || (!rect.height && !rect.width)) {
          const n = p.node.nodeType === 3 ? p.node.parentElement : p.node === el ? el.childNodes[Math.max(0, p.offset - 1)] : p.node;
          const box = n && n.getBoundingClientRect ? n.getBoundingClientRect() : el.getBoundingClientRect();
          rect = { left: box.left + (p.node === el && p.offset > 0 ? 0 : 0), top: p.node === el && p.offset > 0 ? box.bottom - 22 : box.top, height: Math.min(box.height || 22, 26) };
        }
        return { left: rect.left, top: rect.top, height: rect.height || 22 };
      },
      range: (start, end) => rangeFor(start, end),
      highlight(start, end) {
        if (!hl) return;
        if (start == null) { hl.delete('ai-edit'); return; }
        const r = rangeFor(start, end);
        if (r) hl.set('ai-edit', new Highlight(r));
      }
    };
  }

  window.NotesLiveEditor = { create, styleLine, parse, parseTable, tableText };
})();
