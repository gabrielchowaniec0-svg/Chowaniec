// Live editor for Chowaniec Notes: edit a note while it already looks formatted.
// - Bold, italic, headings, lists, quotes, links and code are styled as you type, and the Markdown marks (** _ # - > [ ])
//   stay visible but faint, so nothing is hidden or surprising.
// - Tables, diagrams and code blocks show as the finished picture. Tap one to edit its text; leave it and it turns back.
// - Checkboxes can be ticked right in the editor.
// The <textarea> stays the one source of truth (saving, the AI and Live Notes all keep using it); this editor mirrors
// it both ways. "Show raw" in the notes page swaps back to the plain textarea.
(function () {
  'use strict';

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const FENCE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;
  const TABLE_ROW = /^\s*\|/;
  const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

  // ---------- Inline styling (every source character stays as text, so caret maths is exact) ----------
  const mk = (s) => `<span class="mk">${esc(s)}</span>`;
  const INLINE = /(`+)([^`]+?)\1|\*\*(?=\S)([\s\S]+?)\*\*|__(?=\S)([\s\S]+?)__|~~(?=\S)([\s\S]+?)~~|\*(?=[^\s*])([^*]+?)\*|(^|[^\p{L}\p{N}_])_(?=[^\s_])([^_]+?)_(?![\p{L}\p{N}])|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<)]+)/u;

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
      rest = rest.slice(m.index + m[0].length);
    }
    return out;
  }

  // One source line -> { cls, html, plain }
  function styleLine(line, inCode) {
    if (inCode) return { cls: 'lv-code', html: line ? esc(line) : '<br>' };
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

  // ---------- Blocks: tables and fenced code/diagrams become pictures when the caret is elsewhere ----------
  function parse(src) {
    const lines = src.split('\n');
    const items = [];               // { kind: 'line'|'block', start (offset), lines: [..], code? }
    let off = 0;
    for (let i = 0; i < lines.length;) {
      const f = lines[i].match(FENCE);
      if (f) {
        let j = i + 1;
        const close = new RegExp('^\\s{0,3}' + f[1][0] + '{' + f[1].length + ',}\\s*$');
        while (j < lines.length && !close.test(lines[j])) j++;
        if (j < lines.length) {
          const block = lines.slice(i, j + 1);
          items.push({ kind: 'block', start: off, lines: block, code: true });
          off += block.join('\n').length + 1;
          i = j + 1;
          continue;
        }
      }
      if (TABLE_ROW.test(lines[i]) && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-')) {
        let j = i + 2;
        while (j < lines.length && TABLE_ROW.test(lines[j])) j++;
        const block = lines.slice(i, j);
        items.push({ kind: 'block', start: off, lines: block });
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

  function create({ textarea, host, renderBlock, canToggle, onShortcut }) {
    const el = document.createElement('div');
    el.className = 'lv';
    el.setAttribute('role', 'textbox');
    el.setAttribute('aria-multiline', 'true');
    el.setAttribute('aria-label', 'Note');
    el.spellcheck = true;
    host.appendChild(el);

    let src = textarea.value;
    let items = [];
    let active = -1;                 // index of the block shown as text
    let composing = false;
    let selfWrite = false;
    let readOnly = false;
    let lastCaret = null;
    const undo = [], redo = [];
    let lastPush = 0;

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
      render(caret ? Math.min(caret.start, src.length) : null);
      if (caret) setCaret(Math.min(caret.start, src.length), Math.min(caret.end, src.length));
    }

    function toTextarea() {
      selfWrite = true;
      proto.set.call(textarea, src);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      selfWrite = false;
    }

    // ---------- Rendering with node reuse (unchanged lines and pictures are not rebuilt) ----------
    function render(caretAt) {
      items = parse(src);
      active = -1;
      if (caretAt != null) {
        items.forEach((it, i) => { if (it.kind === 'block' && caretAt >= it.start && caretAt <= it.start + itemLen(it)) active = i; });
      }
      const pool = new Map();
      const taken = new Set();
      [...el.childNodes].forEach((n) => {
        // A line the browser just edited no longer matches what it was built from: only reuse untouched ones.
        if (n.nodeType !== 1 || (n._lvSrc == null && lineText(n) !== n._lvText)) n._lvKey = '';
        const k = n._lvKey || '';
        if (!pool.has(k)) pool.set(k, []);
        pool.get(k).push(n);
      });
      const take = (key, build, plainText) => {
        const list = (key && pool.get(key)) || [];
        while (list.length) { const n = list.shift(); if (!taken.has(n)) { taken.add(n); return n; } }
        if (plainText != null) {                  // typing plain text: keep the very same node under the caret
          const p = pool.get('plain-any') || [];
          const idx = p.findIndex((n) => !taken.has(n) && lineText(n) === plainText && [...n.children].every((c) => c.tagName === 'BR'));
          if (idx >= 0) { const n = p.splice(idx, 1)[0]; n._lvKey = key; taken.add(n); return n; }
        }
        const n = build();
        taken.add(n);
        return n;
      };
      // plain lines can be matched by text alone
      [...el.childNodes].forEach((n) => {
        if (n.nodeType === 1 && n._lvPlain) { if (!pool.has('plain-any')) pool.set('plain-any', []); pool.get('plain-any').push(n); }
      });
      const used = new Set();
      const nodes = [];
      items.forEach((it, i) => {
        if (it.kind === 'block' && i !== active) {
          const text = it.lines.join('\n');
          const key = 'B|' + text;
          const n = take(key, () => {
            const d = document.createElement('div');
            d.className = 'lv-blk';
            d.contentEditable = 'false';
            d._lvKey = key;
            renderBlock(d, text);
            return d;
          });
          n._lvSrc = text;
          nodes.push(n);
          return;
        }
        const code = it.kind === 'block' && it.code;
        it.lines.forEach((line, j) => {
          const inCode = code && j > 0 && j < it.lines.length - 1;
          const st = code && (j === 0 || j === it.lines.length - 1) ? { cls: 'lv-code lv-fence', html: mk(line) } : styleLine(line, inCode);
          const cls = 'lv-ln ' + st.cls + (it.kind === 'block' ? ' lv-open' + (code ? '' : ' lv-table') : '');
          const key = 'L|' + cls + '|' + st.html;
          const n = take(key, () => {
            const d = document.createElement('div');
            d.className = cls;
            d.innerHTML = st.html;
            d._lvKey = key;
            return d;
          }, st.plain && !it.kind.startsWith('b') ? line : null);
          if (n.className !== cls) n.className = cls;
          n._lvPlain = !!st.plain;
          n._lvText = line;
          n._lvSrc = null;
          nodes.push(n);
        });
      });
      nodes.forEach((n, i) => {
        used.add(n);
        if (el.childNodes[i] !== n) el.insertBefore(n, el.childNodes[i] || null);
      });
      [...el.childNodes].forEach((n) => { if (!used.has(n)) n.remove(); });
      if (!el.childNodes.length) { const d = document.createElement('div'); d.className = 'lv-ln'; d.innerHTML = '<br>'; el.appendChild(d); }
      el.classList.toggle('lv-empty', !src);
    }

    // ---------- Reading the DOM back ----------
    const lineText = (n) => (n.nodeType === 3 ? n.nodeValue : n._lvSrc != null ? n._lvSrc : n.textContent).replace(/ /g, ' ').replace(/​/g, '');
    function serialize() {
      const out = [];
      el.childNodes.forEach((n) => {
        if (n.nodeType === 1 && n._lvSrc == null && n.querySelector('div')) {
          // a browser edit nested lines (rare): flatten them
          n.childNodes.forEach((c) => out.push(lineText(c)));
        } else out.push(lineText(n));
      });
      return out.join('\n');
    }

    function topChild(node) {
      while (node && node.parentNode !== el) node = node.parentNode;
      return node;
    }
    function offsetOf(node, offset) {
      if (node === el) {
        let o = 0;
        for (let i = 0; i < offset && i < el.childNodes.length; i++) o += lineText(el.childNodes[i]).length + 1;
        return Math.max(0, Math.min(o, src.length));
      }
      const top = topChild(node);
      if (!top) return null;
      let o = 0;
      for (const c of el.childNodes) { if (c === top) break; o += lineText(c).length + 1; }
      if (top._lvSrc != null) return o;
      const r = document.createRange();
      r.setStart(top, 0);
      try { r.setEnd(node, offset); } catch (e) { return o; }
      return o + r.toString().replace(/​/g, '').length;
    }
    function getCaret() {
      const s = window.getSelection();
      if (!s || !s.rangeCount || !el.contains(s.anchorNode)) return null;
      const a = offsetOf(s.anchorNode, s.anchorOffset), f = offsetOf(s.focusNode, s.focusOffset);
      if (a == null || f == null) return null;
      return { start: Math.min(a, f), end: Math.max(a, f) };
    }
    function pointAt(pos) {
      let o = 0;
      for (const c of el.childNodes) {
        const len = lineText(c).length;
        if (pos <= o + len) {
          if (c._lvSrc != null) return { node: el, offset: [...el.childNodes].indexOf(c) };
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
      render(c);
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
      render(c);
      setCaret(c);
    }

    function newline() {
      const c = getCaret();
      if (!c) return;
      const lineStart = src.lastIndexOf('\n', c.start - 1) + 1;
      const line = src.slice(lineStart, src.indexOf('\n', c.start) === -1 ? src.length : src.indexOf('\n', c.start));
      const m = line.match(/^(\s*)([-*+]|(\d{1,3})([.)]))(\s+)(\[[ xX]\]\s+)?/);
      if (m && c.start === c.end && c.start >= lineStart + m[0].length) {
        if (line.slice(m[0].length).trim() === '' && c.start === lineStart + line.length) {
          return edit(lineStart, lineStart + line.length, '', lineStart);     // empty item: end the list
        }
        const bullet = m[3] ? String(Number(m[3]) + 1) + m[4] : m[2];
        const next = '\n' + m[1] + bullet + m[5] + (m[6] ? '[ ] ' : '');
        return edit(c.start, c.end, next);
      }
      const q = line.match(/^(\s*(?:>\s?)+)/);
      if (q && c.start === c.end && line.slice(q[0].length).trim()) return edit(c.start, c.end, '\n' + q[1]);
      edit(c.start, c.end, '\n');
    }

    el.addEventListener('beforeinput', (e) => {
      if (readOnly) { e.preventDefault(); return; }
      const t = e.inputType;
      if (t === 'insertParagraph' || t === 'insertLineBreak') { e.preventDefault(); newline(); return; }
      if (t === 'insertFromPaste' || t === 'insertFromDrop') {
        const text = e.dataTransfer && e.dataTransfer.getData('text/plain');
        e.preventDefault();
        const c = getCaret();
        if (c && text != null) edit(c.start, c.end, text.replace(/\r\n?/g, '\n'));
        return;
      }
      if (t.startsWith('format')) { e.preventDefault(); return; }
      if (t === 'historyUndo') { e.preventDefault(); history(undo, redo); return; }
      if (t === 'historyRedo') { e.preventDefault(); history(redo, undo); return; }
      const c = getCaret();
      if (!c) return;
      // A selection that crosses a picture, or deleting into one: do it on the text ourselves.
      const crosses = items.some((it, i) => it.kind === 'block' && i !== active && c.start <= it.start + itemLen(it) && c.end >= it.start && c.end !== c.start);
      if (crosses && (t.startsWith('delete') || t.startsWith('insert'))) {
        e.preventDefault();
        edit(c.start, c.end, t.startsWith('insert') ? (e.data || '') : '');
        return;
      }
      if (c.start === c.end && t === 'deleteContentBackward') {
        const prev = items.find((it, i) => it.kind === 'block' && i !== active && it.start + itemLen(it) + 1 === c.start);
        if (prev) { e.preventDefault(); render(prev.start + itemLen(prev)); setCaret(prev.start + itemLen(prev)); }
      }
    });

    el.addEventListener('input', (e) => {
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
      render(c ? c.start : null);
      if (c) setCaret(c.start, c.end);
    });
    el.addEventListener('compositionstart', () => { composing = true; });
    el.addEventListener('compositionend', () => {
      composing = false;
      const next = serialize();
      if (next !== src) { src = next; toTextarea(); }
      const c = getCaret();
      render(c ? c.start : null);
      if (c) setCaret(c.start, c.end);
    });

    el.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); history(e.shiftKey ? redo : undo, e.shiftKey ? undo : redo); return; }
      if (mod && !e.altKey && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); history(redo, undo); return; }
      if (mod && !e.altKey && !e.shiftKey && /^[biu]$/i.test(e.key)) { e.preventDefault(); if (onShortcut && !readOnly) onShortcut(e.key.toLowerCase() === 'b' ? 'bold' : e.key.toLowerCase() === 'i' ? 'italic' : ''); return; }
      if (e.key === 'Tab' && !mod && !e.altKey && !readOnly) {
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
        const sib = top && (e.key === 'ArrowDown' ? top.nextSibling : top.previousSibling);
        if (sib && sib._lvSrc != null) {
          e.preventDefault();
          const idx = items.findIndex((it, i) => it.kind === 'block' && i !== active && it.lines.join('\n') === sib._lvSrc && offsetOf(el, [...el.childNodes].indexOf(sib)) === it.start);
          const it = items[idx];
          if (it) { const pos = e.key === 'ArrowDown' ? it.start : it.start + itemLen(it); render(pos); setCaret(pos); }
        }
      }
    });

    // Tap a picture (table/diagram) to edit its text; tick checkboxes; Ctrl/Cmd+click opens links.
    el.addEventListener('mousedown', (e) => {
      const cb = e.target.closest('.lv-cb');
      if (cb) {
        e.preventDefault();
        if (readOnly && !(canToggle && canToggle())) return;
        const line = topChild(cb);
        const at = offsetOf(el, [...el.childNodes].indexOf(line)) + Number(cb.dataset.col) + 1;
        const ch = src[at];
        if (ch !== ' ' && ch !== 'x' && ch !== 'X') return;
        const keep = getCaret();
        remember(true);
        src = src.slice(0, at) + (ch === ' ' ? 'x' : ' ') + src.slice(at + 1);
        toTextarea();
        render(keep ? keep.start : null);
        if (keep && document.activeElement === el) setCaret(keep.start, keep.end);
        return;
      }
      const link = e.target.closest('.lv-a');
      if (link && (e.ctrlKey || e.metaKey)) { e.preventDefault(); window.open(link.dataset.href, '_blank', 'noopener'); return; }
      const blk = e.target.closest('.lv-blk');
      if (blk && !readOnly) {
        if (e.target.closest('a, input, button, summary')) return;
        e.preventDefault();
        const idx = [...el.childNodes].indexOf(blk);
        const start = offsetOf(el, idx);
        const it = items.find((x) => x.kind === 'block' && x.start === start);
        if (!it) return;
        el.focus({ preventScroll: true });
        const r = blk.getBoundingClientRect();
        const pos = e.clientY > r.top + r.height / 2 ? it.start + itemLen(it) : it.start + it.lines[0].length;
        render(pos);
        setCaret(pos);
      }
    });

    // Leaving an opened table/diagram turns it back into a picture.
    let selTimer = 0;
    document.addEventListener('selectionchange', () => {
      if (document.activeElement !== el || composing) return;
      clearTimeout(selTimer);
      selTimer = setTimeout(() => {
        const c = getCaret();
        if (!c) return;
        lastCaret = c;
        let want = -1;
        items.forEach((it, i) => { if (it.kind === 'block' && c.start >= it.start && c.start <= it.start + itemLen(it)) want = i; });
        if (want !== active) { render(c.start); setCaret(c.start, c.end); }
      }, 120);
    });
    el.addEventListener('blur', () => {
      setTimeout(() => {
        if (document.activeElement === el || active < 0) return;
        render(null);
      }, 150);
    });

    render(null);

    return {
      el,
      // The caret as textarea offsets, so the toolbar's formatting buttons can work on the textarea.
      caret: () => getCaret() || lastCaret,
      focusAt(start, end) { src = textarea.value; el.focus({ preventScroll: true }); render(start); setCaret(start, end); },
      setReadOnly(v) { readOnly = !!v; el.contentEditable = v ? 'false' : 'true'; el.classList.toggle('lv-readonly', !!v); },
      refresh() { src = textarea.value; render(null); },
      remember: () => remember(true)
    };
  }

  window.NotesLiveEditor = { create, styleLine, parse };
})();
