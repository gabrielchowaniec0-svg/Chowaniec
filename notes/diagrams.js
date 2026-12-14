// Diagrams inside notes. Turns fenced code blocks into pictures wherever a note is shown:
//   ```diagram  JSON {"type":"seats", ...}   seat / assignment charts (planes, buses, theater rows, tables)
//   ```diagram  JSON {"type":"layout", ...}  placement layouts (stage blocking, rooms, floor plans)
//   ```mermaid  any Mermaid diagram (flowcharts, timelines, gantt, pie, family/org charts), loaded only when needed
// If a block can't be drawn, the original code stays visible with a short note, so nothing is ever lost.
(function () {
  'use strict';
  const COLORS = {
    red: '#ef4444', orange: '#f97316', amber: '#f59e0b', yellow: '#eab308', green: '#22c55e', teal: '#14b8a6',
    blue: '#3b82f6', indigo: '#6366f1', purple: '#a855f7', pink: '#ec4899', gray: '#9ca3af', grey: '#9ca3af', black: '#111827'
  };
  const AUTO = ['#3b82f6', '#f97316', '#22c55e', '#a855f7', '#ec4899', '#14b8a6', '#ef4444', '#6366f1', '#f59e0b', '#0ea5e9'];
  const MERMAID_URL = 'https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const color = (c, fallback) => COLORS[String(c || '').toLowerCase()] || (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : fallback);
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const clip = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

  function rowsOf(spec) {
    const r = spec.rows;
    if (Array.isArray(r)) return r.slice(0, 80).map(String);
    if (r && typeof r === 'object') {
      const a = Math.round(num(r.from, 1)), b = Math.round(num(r.to, a));
      const out = [];
      for (let i = a; i <= b && out.length < 80; i++) out.push(String(i));
      return out;
    }
    const n = Math.min(80, Math.max(1, Math.round(num(r, 5))));
    return Array.from({ length: n }, (_, i) => String(i + 1));
  }

  // ---------- Seat / assignment chart ----------
  function seats(spec) {
    const cols = (Array.isArray(spec.columns) && spec.columns.length ? spec.columns : ['A', 'B', 'C', '', 'D', 'E', 'F']).slice(0, 16).map((c) => (c == null ? '' : String(c)));
    const rows = rowsOf(spec);
    const assigned = spec.seats && typeof spec.seats === 'object' ? spec.seats : {};
    const blocked = new Set((Array.isArray(spec.blocked) ? spec.blocked : []).map((x) => String(x).toUpperCase()));
    const userColors = spec.colors && typeof spec.colors === 'object' ? spec.colors : {};
    const people = [...new Set(Object.values(assigned).map(String))];
    const taken = new Set(Object.values(userColors).map((c) => color(c, '')));
    const palette = AUTO.filter((c) => !taken.has(c)).concat(AUTO.filter((c) => taken.has(c)));
    const auto = people.filter((p) => !userColors[p]);
    const colorFor = (who) => color(userColors[who], palette[auto.indexOf(who) % palette.length]);
    const sections = Array.isArray(spec.sections) ? spec.sections : [];
    const sectionAt = (row) => sections.find((s) => String(s.from) === row);
    const lookup = {};
    Object.keys(assigned).forEach((k) => { lookup[k.toUpperCase().replace(/\s+/g, '')] = assigned[k]; });

    const cabin = !!spec.cabin;
    const exits = new Set((Array.isArray(spec.exits) ? spec.exits : []).map(String));
    const CW = 64, CH = 46, AISLE = 26, LABEL = 34, SECTION = 22;
    const PAD = cabin ? 40 : 14;
    const xs = []; let x = PAD + LABEL;
    cols.forEach((c) => { xs.push(x); x += c ? CW + 4 : AISLE; });
    const width = x + PAD;
    const NOSE = cabin ? 110 : 0;
    let y = 14 + 20 + (spec.title ? 26 : 0) + NOSE;
    let svg = '';
    if (spec.title) svg += `<text x="${width / 2}" y="${14 + 16}" text-anchor="middle" class="dg-title">${esc(clip(spec.title, 60))}</text>`;
    const cabinTop = y - 24;
    cols.forEach((c, i) => { if (c) svg += `<text x="${xs[i] + CW / 2}" y="${y - 6}" text-anchor="middle" class="dg-head">${esc(clip(c, 4))}</text>`; });
    rows.forEach((row) => {
      const sec = sectionAt(row);
      if (sec && sec.label) {
        y += 4;
        svg += `<text x="${PAD}" y="${y + 13}" class="dg-section">${esc(clip(sec.label, 40))}</text><line x1="${PAD}" x2="${width - PAD}" y1="${y + 18}" y2="${y + 18}" class="dg-rule"/>`;
        y += SECTION;
      }
      svg += `<text x="${PAD + LABEL - 8}" y="${y + CH / 2 + 5}" text-anchor="end" class="dg-head">${esc(clip(row, 4))}</text>`;
      if (exits.has(String(row))) {
        svg += `<g class="dg-exit"><rect x="${PAD - 30}" y="${y + CH / 2 - 9}" width="26" height="18" rx="4"/><text x="${PAD - 17}" y="${y + CH / 2 + 4}" text-anchor="middle">EXIT</text></g>` +
          `<g class="dg-exit"><rect x="${width - PAD + 4}" y="${y + CH / 2 - 9}" width="26" height="18" rx="4"/><text x="${width - PAD + 17}" y="${y + CH / 2 + 4}" text-anchor="middle">EXIT</text></g>`;
      }
      cols.forEach((c, i) => {
        if (!c) return;
        const key = (row + c).toUpperCase().replace(/\s+/g, '');
        const who = lookup[key] != null ? String(lookup[key]) : (lookup[(c + row).toUpperCase()] != null ? String(lookup[(c + row).toUpperCase()]) : '');
        const isBlocked = blocked.has(key) || blocked.has(String(row).toUpperCase());
        const fill = who ? colorFor(who) : 'none';
        svg += `<g data-seat="${esc(row + c)}"${who ? ` class="dg-drag" data-who="${esc(who)}"` : ''}><title>${esc(row + c)}${who ? ': ' + esc(who) : isBlocked ? ': not available' : ': free'}</title>` +
          `<rect x="${xs[i]}" y="${y}" width="${CW}" height="${CH}" rx="9" class="${who ? 'dg-seat taken' : isBlocked ? 'dg-seat blocked' : 'dg-seat'}" ${who ? `style="fill:${fill};stroke:${fill}"` : ''}/>`;
        if (who) svg += `<text x="${xs[i] + CW / 2}" y="${y + CH / 2 + 4}" text-anchor="middle" class="dg-name">${esc(clip(who, 9))}</text>`;
        else svg += `<text x="${xs[i] + CW / 2}" y="${y + CH / 2 + 4}" text-anchor="middle" class="dg-free">${isBlocked ? '×' : esc(row + c)}</text>`;
        svg += '</g>';
      });
      y += CH + 6;
    });
    const height = y + (cabin ? 70 : 14);
    if (cabin) {
      // An airplane outline: a rounded nose at the top, straight sides, and a tapered tail end.
      const l = PAD - 34, r = width - PAD + 34, mid = width / 2, top = cabinTop - NOSE + 10, bottom = height - 10;
      const outline = `M ${l} ${cabinTop} C ${l} ${top + 30}, ${mid - 40} ${top}, ${mid} ${top} C ${mid + 40} ${top}, ${r} ${top + 30}, ${r} ${cabinTop} L ${r} ${bottom - 40} Q ${r} ${bottom}, ${mid + 30} ${bottom} L ${mid - 30} ${bottom} Q ${l} ${bottom}, ${l} ${bottom - 40} Z`;
      const cockpit = `M ${mid - 34} ${top + 46} Q ${mid} ${top + 26}, ${mid + 34} ${top + 46}`;
      svg = `<path d="${outline}" class="dg-cabin"/><path d="${cockpit}" class="dg-cockpit"/>` + svg;
    }
    let legend = '';
    const keyItems = Array.isArray(spec.legend) && spec.legend.length
      ? spec.legend.slice(0, 20).map((k) => ({ label: k && k.label, color: color(k && k.color, '#9ca3af') }))
      : people.slice(0, 30).map((p) => ({ label: p, color: colorFor(p) }));
    if (keyItems.length) legend = `<div class="dg-legend">${keyItems.map((k) => `<span><i style="background:${k.color}"></i>${esc(clip(k.label, 40))}</span>`).join('')}</div>`;
    if (spec.note) legend += `<p class="dg-note">${esc(clip(spec.note, 300))}</p>`;
    return frame(svgTag(width, height, spec.title || 'Seat chart', svg), legend);
  }

  // ---------- Placement layout ----------
  function layout(spec) {
    const W = Math.min(60, Math.max(2, num(spec.width, 10))), H = Math.min(60, Math.max(2, num(spec.height, 6)));
    const U = Math.max(28, Math.min(56, Math.floor(640 / W)));
    const PAD = 18, TOP = (spec.title ? 30 : 0) + (spec.top ? 22 : 0) + PAD, BOTTOM = (spec.bottom ? 26 : 0) + PAD;
    const width = W * U + PAD * 2, height = H * U + TOP + BOTTOM;
    const ox = PAD, oy = TOP;
    let svg = '';
    if (spec.title) svg += `<text x="${width / 2}" y="${PAD + 12}" text-anchor="middle" class="dg-title">${esc(clip(spec.title, 60))}</text>`;
    if (spec.top) svg += `<text x="${width / 2}" y="${oy - 8}" text-anchor="middle" class="dg-edge">${esc(clip(spec.top, 40))}</text>`;
    if (spec.bottom) svg += `<text x="${width / 2}" y="${oy + H * U + 20}" text-anchor="middle" class="dg-edge">${esc(clip(spec.bottom, 40))}</text>`;
    svg += `<rect x="${ox}" y="${oy}" width="${W * U}" height="${H * U}" rx="10" class="dg-floor"/>`;
    for (let i = 1; i < W; i++) svg += `<line x1="${ox + i * U}" x2="${ox + i * U}" y1="${oy}" y2="${oy + H * U}" class="dg-grid"/>`;
    for (let j = 1; j < H; j++) svg += `<line y1="${oy + j * U}" y2="${oy + j * U}" x1="${ox}" x2="${ox + W * U}" class="dg-grid"/>`;
    (Array.isArray(spec.zones) ? spec.zones : []).slice(0, 20).forEach((z) => {
      if (!z) return;
      const zx = ox + num(z.x, 0) * U, zy = oy + num(z.y, 0) * U, zw = Math.max(0.5, num(z.w, 2)) * U, zh = Math.max(0.5, num(z.h, 2)) * U;
      const c = color(z.color, '#9ca3af');
      svg += `<g><rect x="${zx}" y="${zy}" width="${zw}" height="${zh}" rx="8" style="fill:${c};stroke:${c}" class="dg-zone"/>` +
        `<text x="${zx + 8}" y="${zy + 16}" class="dg-zonelabel" style="fill:${c}">${esc(clip(z.label, 30))}</text></g>`;
    });
    svg += '<defs><marker id="dg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" class="dg-arrowhead"/></marker></defs>';
    const items = (Array.isArray(spec.items) ? spec.items : []).slice(0, 120);
    const people = [];
    items.forEach((it, k) => {
      if (!it) return;
      const shape = it.shape === 'rect' || it.shape === 'label' ? it.shape : 'circle';
      const w = Math.max(0.3, num(it.w, 1)), h = Math.max(0.3, num(it.h, 1));
      const cx = ox + num(it.x, 0) * U, cy = oy + num(it.y, 0) * U;
      const fill = color(it.color, shape === 'rect' ? '#d1d5db' : AUTO[k % AUTO.length]);
      const label = esc(clip(it.label, 24));
      const drag = `class="dg-drag" data-item="${k}"`;
      if (shape === 'circle') {
        const r = U * 0.42 * Math.min(w, h);
        svg += `<g ${drag}><title>${label}</title><circle cx="${cx}" cy="${cy}" r="${r}" style="fill:${fill}" class="dg-dot"/>` +
          `<text x="${cx}" y="${cy + r + 14}" text-anchor="middle" class="dg-label">${label}</text>` +
          `<text x="${cx}" y="${cy + 5}" text-anchor="middle" class="dg-initial">${esc(String(it.label || '?').trim().charAt(0).toUpperCase())}</text></g>`;
      } else if (shape === 'rect') {
        // x,y are the centre of the box
        svg += `<g ${drag}><title>${label}</title><rect x="${cx - (w * U) / 2}" y="${cy - (h * U) / 2}" width="${w * U}" height="${h * U}" rx="6" style="fill:${fill}" class="dg-box"/>` +
          `<text x="${cx}" y="${cy + 5}" text-anchor="middle" class="dg-boxlabel">${label}</text></g>`;
      } else {
        svg += `<g ${drag}><text x="${cx}" y="${cy + 5}" text-anchor="middle" class="dg-free-label">${label}</text></g>`;
      }
      if (shape === 'circle' && it.label) people.push({ label: it.label, fill });
    });
    (Array.isArray(spec.arrows) ? spec.arrows : []).slice(0, 60).forEach((a) => {
      if (!a || !Array.isArray(a.from) || !Array.isArray(a.to)) return;
      let x1 = ox + num(a.from[0], 0) * U, y1 = oy + num(a.from[1], 0) * U, x2 = ox + num(a.to[0], 0) * U, y2 = oy + num(a.to[1], 0) * U;
      const len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len;
      const near = (px, py) => items.some((it) => it && (it.shape || 'circle') === 'circle' && Math.hypot(ox + num(it.x, 0) * U - px, oy + num(it.y, 0) * U - py) < U * 0.3);
      if (len > U && near(x1, y1)) { x1 += ux * U * 0.48; y1 += uy * U * 0.48; }       // start at the edge of a person's circle
      if (len > U && near(x2, y2)) { x2 -= ux * U * 0.5; y2 -= uy * U * 0.5; }
      svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="dg-arrow" marker-end="url(#dg-arrow)"/>`;
      // label beside the middle of the arrow, on the side away from the line
      const nx = -uy, ny = ux, side = ny > 0 ? -1 : 1;
      if (a.label) svg += `<text x="${(x1 + x2) / 2 + nx * 12 * side}" y="${(y1 + y2) / 2 + ny * 12 * side + 4}" text-anchor="middle" class="dg-arrowlabel">${esc(clip(a.label, 24))}</text>`;
    });
    let legend = '';
    if (Array.isArray(spec.legend) && spec.legend.length) legend = `<div class="dg-legend">${spec.legend.slice(0, 20).map((k) => `<span><i style="background:${color(k && k.color, '#9ca3af')}"></i>${esc(clip(k && k.label, 40))}</span>`).join('')}</div>`;
    if (spec.note) legend += `<p class="dg-note">${esc(clip(spec.note, 300))}</p>`;
    return frame(svgTag(width, height, spec.title || 'Layout', svg).replace('<svg ', `<svg data-u="${U}" `), legend);
  }

  // Shrinks to fit the screen, but never below a readable size (then it scrolls sideways instead).
  const svgTag = (w, h, label, body) => `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:${w}px;min-width:${Math.min(w, 400)}px" role="img" aria-label="${esc(label)}">${body}</svg>`;
  // ---------- Charts ----------
  // {"type":"chart","kind":"bar"|"pie"|"line","title":"Posts this month","labels":["Lily","Mimi"],"series":[{"name":"Posts","values":[3,5]}]}
  function chart(spec) {
    const kind = ['bar', 'pie', 'line'].includes(spec.kind) ? spec.kind : 'bar';
    const labels = (Array.isArray(spec.labels) ? spec.labels : []).slice(0, 40).map((l) => clip(l, 16));
    const series = (Array.isArray(spec.series) ? spec.series : (Array.isArray(spec.values) ? [{ name: spec.title || '', values: spec.values }] : []))
      .slice(0, 6).map((sr, i) => ({ name: clip(sr && sr.name || '', 24), color: color(sr && sr.color, AUTO[i % AUTO.length]), values: labels.map((_, j) => num(sr && sr.values && sr.values[j], 0)) }));
    if (!labels.length || !series.length) throw new Error('no data');
    const fmt = (v) => (Math.abs(v) >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : String(Math.round(v * 10) / 10));
    let svg = '', W = 600, H = 320;
    const T = spec.title ? 30 : 6;
    if (spec.title) svg += `<text x="${W / 2}" y="20" text-anchor="middle" class="dg-title">${esc(clip(spec.title, 60))}</text>`;
    let legend = '';
    if (kind === 'pie') {
      const vals = series[0].values.map((v) => Math.max(0, v));
      const total = vals.reduce((a, b) => a + b, 0) || 1;
      const cx = W / 2, cy = T + 130, R = 110, r = 62;
      let a0 = -Math.PI / 2;
      vals.forEach((v, i) => {
        const a1 = a0 + (v / total) * Math.PI * 2;
        const big = a1 - a0 > Math.PI ? 1 : 0;
        const p = (a, rad) => `${cx + rad * Math.cos(a)} ${cy + rad * Math.sin(a)}`;
        const c = color(spec.colors && spec.colors[i], AUTO[i % AUTO.length]);
        if (v > 0) svg += `<path d="M ${p(a0, R)} A ${R} ${R} 0 ${big} 1 ${p(a1 - 0.0001, R)} L ${p(a1 - 0.0001, r)} A ${r} ${r} 0 ${big} 0 ${p(a0, r)} Z" style="fill:${c}" class="dg-slice"><title>${esc(labels[i])}: ${fmt(v)}</title></path>`;
        a0 = a1;
      });
      svg += `<text x="${cx}" y="${cy - 2}" text-anchor="middle" class="dg-title">${fmt(total)}</text><text x="${cx}" y="${cy + 16}" text-anchor="middle" class="dg-head">${esc(clip(spec.unit || 'total', 14))}</text>`;
      H = T + 270;
      legend = `<div class="dg-legend">${labels.map((l, i) => `<span><i style="background:${color(spec.colors && spec.colors[i], AUTO[i % AUTO.length])}"></i>${esc(l)} · ${fmt(vals[i])} (${Math.round((vals[i] / total) * 100)}%)</span>`).join('')}</div>`;
    } else {
      const L = 46, B = 52, R = 14, ph = H - T - B, pw = W - L - R;
      const all = series.flatMap((sr) => sr.values);
      const max = Math.max(1, ...all), min = Math.min(0, ...all);
      // Round steps (1, 2, 2.5, 5 × 10ⁿ) so the axis reads 0, 2, 4, 6 rather than 0, 1.3, 2.5.
      const raw = ((max - min) || 1) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
      const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((v) => v >= raw);
      const top = Math.ceil(max / step) * step, ticks = Math.round((top - min) / step);
      const yOf = (v) => T + ph - ((v - min) / ((top - min) || 1)) * ph;
      for (let g = 0; g <= ticks; g++) {
        const v = min + step * g;
        svg += `<line x1="${L}" x2="${W - R}" y1="${yOf(v)}" y2="${yOf(v)}" class="dg-rule"/><text x="${L - 8}" y="${yOf(v) + 4}" text-anchor="end" class="dg-free">${fmt(v)}</text>`;
      }
      const slot = pw / labels.length;
      labels.forEach((l, j) => {
        const x = L + slot * j + slot / 2;
        svg += `<text x="${x}" y="${T + ph + 18}" text-anchor="${labels.length > 8 ? 'end' : 'middle'}" class="dg-head"${labels.length > 8 ? ` transform="rotate(-35 ${x} ${T + ph + 18})"` : ''}>${esc(l)}</text>`;
      });
      if (kind === 'bar') {
        const bw = Math.min(46, (slot * 0.7) / series.length);
        series.forEach((sr, si) => sr.values.forEach((v, j) => {
          const x = L + slot * j + slot / 2 - (bw * series.length) / 2 + bw * si;
          const y0 = yOf(Math.max(0, v)), y1 = yOf(Math.min(0, v));
          svg += `<rect x="${x + 1}" y="${y0}" width="${bw - 2}" height="${Math.max(1, y1 - y0)}" rx="4" style="fill:${sr.color}"><title>${esc(labels[j])}: ${fmt(v)}</title></rect>`;
          if (series.length === 1) svg += `<text x="${x + bw / 2}" y="${y0 - 6}" text-anchor="middle" class="dg-head">${fmt(v)}</text>`;
        }));
      } else {
        series.forEach((sr) => {
          const pts = sr.values.map((v, j) => `${L + slot * j + slot / 2},${yOf(v)}`);
          svg += `<polyline points="${pts.join(' ')}" fill="none" style="stroke:${sr.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
          sr.values.forEach((v, j) => { svg += `<circle cx="${L + slot * j + slot / 2}" cy="${yOf(v)}" r="4.5" style="fill:${sr.color}" stroke="#fff" stroke-width="2"><title>${esc(labels[j])}: ${fmt(v)}</title></circle>`; });
        });
      }
      if (series.length > 1 || series[0].name) legend = `<div class="dg-legend">${series.map((sr) => `<span><i style="background:${sr.color}"></i>${esc(sr.name)}</span>`).join('')}</div>`;
    }
    if (spec.note) legend += `<p class="dg-note">${esc(clip(spec.note, 300))}</p>`;
    return frame(svgTag(W, H, spec.title || 'Chart', svg), legend);
  }

  // ---------- Countdown (trip timelines) ----------
  // {"type":"countdown","title":"Kraków trip","zone":"America/Chicago","events":[{"label":"Takeoff","at":"2026-12-20 16:30"}]}
  // Times are in the family's time zone unless the block or the event says otherwise, so the countdown stays right
  // even when a phone is in another country.
  function zoneOffset(ms, zone) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms));
    const get = (t) => Number(parts.find((p) => p.type === t).value);
    return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - Math.floor(ms / 1000) * 1000;
  }
  const familyZone = () => window.NotesFamilyZone || (() => { try { return localStorage.getItem('chowaniec_family_zone'); } catch (e) { return null; } })() || 'America/Chicago';
  function zonedToUtc(text, zone) {
    const m = String(text || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/);
    if (!m) return NaN;
    let tz = zone;
    try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch (e) { tz = familyZone(); }
    const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    let utc = guess - zoneOffset(guess, tz);
    utc = guess - zoneOffset(utc, tz);
    return utc;
  }
  function untilText(ms, big) {
    if (ms <= 0) return '';
    const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (d) return `${d}d ${h}h${big ? ` ${m}m` : ''}`;
    if (h) return big ? `${h}h ${m}m ${s % 60}s` : `${h}h ${m}m`;
    return big ? `${m}m ${s % 60}s` : `${Math.max(1, m)}m`;
  }
  function countdown(spec) {
    const zone = spec.zone || familyZone();
    const events = (Array.isArray(spec.events) ? spec.events : []).slice(0, 40)
      .map((e) => ({ label: clip(e && e.label || 'Event', 60), at: zonedToUtc(e && e.at, (e && e.zone) || zone), zone: (e && e.zone) || zone }))
      .filter((e) => Number.isFinite(e.at)).sort((a, b) => a.at - b.at);
    if (!events.length) throw new Error('no events');
    const when = (e) => new Intl.DateTimeFormat(undefined, { timeZone: e.zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(e.at)).replace(/, (\d+:)/, ' · $1');
    return `<div class="cd" data-cd='${esc(JSON.stringify(events.map((e) => [e.at, e.label])))}'>
      ${spec.title ? `<div class="cd-title">${esc(clip(spec.title, 60))}</div>` : ''}
      <div class="cd-next"><span class="cd-nlabel"></span><b class="cd-big"></b></div>
      <ol class="cd-list">${events.map((e, i) => `<li data-i="${i}"><span class="cd-dot"></span><span class="cd-l">${esc(e.label)}</span><small>${esc(when(e))}</small><em></em></li>`).join('')}</ol>
      ${spec.note ? `<p class="dg-note">${esc(clip(spec.note, 300))}</p>` : ''}</div>`;
  }
  function tickCountdowns() {
    const now = Date.now();
    document.querySelectorAll('.cd[data-cd]').forEach((box) => {
      let events;
      try { events = JSON.parse(box.dataset.cd); } catch (e) { return; }
      const next = events.findIndex((e) => e[0] > now);
      box.querySelectorAll('li[data-i]').forEach((li) => {
        const [at] = events[Number(li.dataset.i)];
        const done = at <= now;
        li.classList.toggle('done', done);
        li.classList.toggle('next', Number(li.dataset.i) === next);
        const em = li.querySelector('em');
        const t = done ? (now - at < 3600000 ? 'now' : 'done') : 'in ' + untilText(at - now);
        if (em.textContent !== t) em.textContent = t;
      });
      const label = box.querySelector('.cd-nlabel'), big = box.querySelector('.cd-big');
      if (next === -1) { label.textContent = 'All done'; big.textContent = '✓'; }
      else { label.textContent = events[next][1]; big.textContent = untilText(events[next][0] - now, true); }
    });
  }
  setInterval(tickCountdowns, 1000);

  // ---------- Agenda timer (meetings) ----------
  // {"type":"agenda","title":"Filming plan","items":[{"label":"Shot list","minutes":5},{"label":"Props","minutes":3}]}
  // Start runs a timer for each item on this device; it buzzes when an item's time is up.
  const agKey = (text) => { let h = 0; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0; return 'chowaniec_agenda_' + h; };
  const agRead = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const agWrite = (k, v) => { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch (e) { /* ignore */ } };
  function agenda(spec, source) {
    const items = (Array.isArray(spec.items) ? spec.items : []).slice(0, 30)
      .map((it) => ({ label: clip(it && it.label || 'Item', 60), who: clip(it && it.who || '', 30), min: Math.max(0.5, Math.min(240, num(it && it.minutes, 5))) }));
    if (!items.length) throw new Error('no items');
    const total = items.reduce((a, it) => a + it.min, 0);
    return `<div class="ag dg-interactive" data-ag="${esc(agKey(source))}" data-items='${esc(JSON.stringify(items.map((i) => i.min)))}'>
      <div class="ag-head"><div><div class="cd-title">${esc(clip(spec.title || 'Agenda', 60))}</div><div class="ag-total">${Math.round(total)} min total</div></div>
        <div class="ag-ctl"><button type="button" class="ag-btn" data-ag-do="start">Start</button><button type="button" class="ag-btn ghost" data-ag-do="next">Next</button><button type="button" class="ag-btn ghost" data-ag-do="stop">Stop</button></div></div>
      <ol class="ag-list">${items.map((it, i) => `<li data-i="${i}"><span class="ag-n">${i + 1}</span><span class="ag-l">${esc(it.label)}${it.who ? `<small>${esc(it.who)}</small>` : ''}</span><em>${it.min} min</em><i class="ag-bar"><b></b></i></li>`).join('')}</ol></div>`;
  }
  function agState(box) { return agRead(box.dataset.ag); }
  function tickAgendas() {
    const now = Date.now();
    document.querySelectorAll('.ag[data-ag]').forEach((box) => {
      const st = agState(box);
      const mins = JSON.parse(box.dataset.items || '[]');
      box.classList.toggle('running', !!st);
      box.querySelectorAll('li[data-i]').forEach((li) => {
        const i = Number(li.dataset.i);
        const em = li.querySelector('em'), bar = li.querySelector('.ag-bar b');
        li.classList.remove('now', 'done', 'over');
        if (!st) { em.textContent = `${mins[i]} min`; bar.style.width = '0'; return; }
        if (i < st.i) { li.classList.add('done'); em.textContent = 'done'; bar.style.width = '100%'; return; }
        if (i > st.i) { em.textContent = `${mins[i]} min`; bar.style.width = '0'; return; }
        const used = now - st.since, len = mins[i] * 60000, left = len - used;
        li.classList.add('now');
        if (left < 0) li.classList.add('over');
        const s = Math.abs(Math.round(left / 1000));
        em.textContent = (left < 0 ? '+' : '') + `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` + (left < 0 ? ' over' : ' left');
        bar.style.width = Math.min(100, (used / len) * 100) + '%';
        if (left < 0 && !st.buzzed) { st.buzzed = true; agWrite(box.dataset.ag, st); try { navigator.vibrate && navigator.vibrate([180, 80, 180]); } catch (e) { /* ignore */ } }
      });
    });
  }
  setInterval(tickAgendas, 1000);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ag-do]');
    if (!b) return;
    const box = b.closest('.ag');
    const mins = JSON.parse(box.dataset.items || '[]');
    const st = agState(box);
    const what = b.dataset.agDo;
    if (what === 'start') agWrite(box.dataset.ag, st || { i: 0, since: Date.now() });
    else if (what === 'next' && st) agWrite(box.dataset.ag, st.i + 1 < mins.length ? { i: st.i + 1, since: Date.now() } : null);
    else if (what === 'stop') agWrite(box.dataset.ag, null);
    tickAgendas();
  });

  const frame = (svg, extra) => `<div class="dg-scroll">${svg}</div>${extra || ''}`;

  function failed(pre, why) {
    if (pre.dataset.dgFailed) return;
    pre.dataset.dgFailed = '1';
    const n = document.createElement('p');
    n.className = 'dg-error';
    n.textContent = why;
    pre.parentNode.insertBefore(n, pre);
  }

  function drawJson(code) {
    const pre = code.closest('pre') || code;
    let spec;
    try { spec = JSON.parse(code.textContent); if (/language-countdown/.test(code.className) && spec && !spec.type) spec.type = 'countdown'; if (/language-agenda/.test(code.className) && spec && !spec.type) spec.type = 'agenda'; } catch (e) { return failed(pre, 'This diagram could not be drawn (its data has a mistake). Ask the AI to fix it.'); }
    const kind = String(spec && spec.type || '').toLowerCase();
    let html;
    try {
      if (kind === 'seats' || kind === 'seat' || kind === 'assignment') html = seats(spec);
      else if (kind === 'layout' || kind === 'placement' || kind === 'floorplan') html = layout(spec);
      else if (kind === 'countdown' || kind === 'timeline-countdown') html = countdown(spec);
      else if (kind === 'agenda') html = agenda(spec, code.textContent);
      else if (kind === 'chart' || kind === 'bar' || kind === 'pie' || kind === 'line') { if (kind !== 'chart') spec.kind = kind; html = chart(spec); }
      else return failed(pre, 'Unknown diagram type "' + (spec && spec.type) + '".');
    } catch (e) { return failed(pre, 'This diagram could not be drawn.'); }
    const box = document.createElement('figure');
    box.className = 'dg-box-wrap';
    box.innerHTML = html;                 // built only from escaped text and numbers above
    box._dgSpec = spec;
    box._dgLang = (code.className.match(/language-(\w+)/) || [])[1] || 'diagram';
    box.dataset.kind = kind;
    pre.replaceWith(box);
    if (kind === 'countdown') tickCountdowns();
    if (kind === 'agenda') tickAgendas();
  }

  let mermaidLoad = null;
  function loadMermaid() {
    if (window.mermaid) return Promise.resolve(window.mermaid);
    if (!mermaidLoad) {
      mermaidLoad = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = MERMAID_URL;
        s.onload = () => {
          try { window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral', fontFamily: 'inherit' }); } catch (e) { /* ignore */ }
          resolve(window.mermaid);
        };
        s.onerror = () => { mermaidLoad = null; reject(new Error('offline')); };
        document.head.appendChild(s);
      });
    }
    return mermaidLoad;
  }
  let mid = 0;
  const mermaidCache = new Map();
  async function drawMermaid(code) {
    const pre = code.closest('pre') || code;
    const src = code.textContent;
    const box = document.createElement('figure');
    box.className = 'dg-box-wrap';
    if (mermaidCache.has(src)) { box.innerHTML = `<div class="dg-scroll">${mermaidCache.get(src)}</div>`; pre.replaceWith(box); return; }
    pre.classList.add('dg-pending');
    try {
      const mermaid = await loadMermaid();
      const id = 'dg-m' + (++mid);
      pre.dataset.dgId = id;
      const { svg } = await mermaid.render(id, src);
      mermaidCache.set(src, svg);
      if (!pre.isConnected) return;
      box.innerHTML = `<div class="dg-scroll">${svg}</div>`;
      pre.replaceWith(box);
    } catch (e) {
      ['d', ''].forEach((p) => { const left = document.getElementById(p + (pre.dataset.dgId || '-none-')); if (left && !left.closest('.dg-box-wrap')) left.remove(); });
      pre.classList.remove('dg-pending');
      if (pre.isConnected) failed(pre, e && e.message === 'offline' ? 'Connect to the internet to see this diagram.' : 'This diagram could not be drawn (its code has a mistake). Ask the AI to fix it.');
    }
  }

  // ---------- Drag to edit (seat charts and layouts in the live editor) ----------
  // Dragging a person to another seat swaps them; dragging a layout item moves it (snapped to half a grid square).
  // The new JSON is sent to the editor with a "dg-change" event on the diagram.
  let drag = null;
  document.addEventListener('pointerdown', (e) => {
    const g = e.target.closest && e.target.closest('.dg-drag');
    const fig = g && g.closest('.dg-box-wrap');
    if (!fig || !fig._dgSpec || !fig.closest('.lv-dblk') || !fig.closest('.lv[contenteditable="true"]')) return;
    const svg = g.ownerSVGElement;
    const m = svg.getScreenCTM();
    if (!m) return;
    e.preventDefault();
    drag = { g, fig, svg, m: m.inverse(), x0: e.clientX, y0: e.clientY, moved: false, id: e.pointerId };
    try { g.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
    g.classList.add('dg-dragging');
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    const k = drag.m.a;                      // screen px -> svg units
    drag.g.setAttribute('transform', `translate(${dx * k} ${dy * drag.m.d})`);
    if (drag.g.dataset.seat) {
      drag.g.style.pointerEvents = 'none';
      const under = document.elementFromPoint(e.clientX, e.clientY);
      drag.fig.querySelectorAll('.dg-target').forEach((t) => t.classList.remove('dg-target'));
      const seat = under && under.closest && under.closest('[data-seat]');
      if (seat && seat !== drag.g && drag.fig.contains(seat)) seat.classList.add('dg-target');
      drag.over = seat && seat !== drag.g ? seat.dataset.seat : null;
    }
  });
  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag;
    drag = null;
    d.g.classList.remove('dg-dragging');
    d.g.style.pointerEvents = '';
    d.fig.querySelectorAll('.dg-target').forEach((t) => t.classList.remove('dg-target'));
    if (!d.moved || e.type === 'pointercancel') { d.g.removeAttribute('transform'); return; }
    const spec = JSON.parse(JSON.stringify(d.fig._dgSpec));
    if (d.g.dataset.seat) {
      if (!d.over) { d.g.removeAttribute('transform'); return; }
      const seats = spec.seats || (spec.seats = {});
      const keyOf = (label) => Object.keys(seats).find((k) => k.toUpperCase().replace(/\s+/g, '') === label.toUpperCase()) || label;
      const from = keyOf(d.g.dataset.seat), to = keyOf(d.over);
      const a = seats[from], b = seats[to];
      delete seats[from];
      if (b != null) seats[from] = b;
      seats[to] = a;
    } else {
      const it = spec.items && spec.items[Number(d.g.dataset.item)];
      const U = Number(d.svg.getAttribute('data-u')) || 40;
      if (!it) return;
      const snap = (v) => Math.round(v * 2) / 2;
      const dxu = ((e.clientX - d.x0) * d.m.a) / U, dyu = ((e.clientY - d.y0) * d.m.d) / U;
      it.x = Math.max(0, Math.min(num(spec.width, 10), snap(num(it.x, 0) + dxu)));
      it.y = Math.max(0, Math.min(num(spec.height, 6), snap(num(it.y, 0) + dyu)));
    }
    d.fig.dispatchEvent(new CustomEvent('dg-change', { bubbles: true, detail: { spec, lang: d.fig._dgLang } }));
  }
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);

  function enhance(root) {
    if (!root) return;
    root.querySelectorAll('pre > code').forEach((code) => {
      const cls = code.className || '';
      if (/\blanguage-(diagram|chart|layout|seats|countdown|agenda)\b/.test(cls)) drawJson(code);
      else if (/\blanguage-mermaid\b/.test(cls)) drawMermaid(code);
    });
  }

  const css = document.createElement('style');
  css.textContent = `
  .dg-box-wrap { margin: 1.1rem 0; padding: 12px; border: 1px solid #e5e7eb; border-radius: 18px; background: #fff; }
  .dg-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
  .dg-scroll svg { display: block; margin: 0 auto; max-width: none; height: auto; font-family: Outfit, system-ui, sans-serif; }
  .dg-title { font-size: 17px; font-weight: 700; fill: #111827; }
  .dg-head { font-size: 12px; font-weight: 600; fill: #6b7280; }
  .dg-section { font-size: 12px; font-weight: 700; fill: #374151; text-transform: uppercase; letter-spacing: .05em; }
  .dg-rule { stroke: #e5e7eb; }
  .dg-seat { fill: #f9fafb; stroke: #d1d5db; stroke-width: 1.5; }
  .dg-seat.taken { fill-opacity: .9; }
  .dg-seat.blocked { fill: #f3f4f6; stroke: #e5e7eb; stroke-dasharray: 4 3; }
  .dg-name { font-size: 12px; font-weight: 700; fill: #fff; paint-order: stroke; stroke: rgba(0,0,0,.25); stroke-width: 2px; }
  .dg-free { font-size: 11px; fill: #9ca3af; }
  .dg-floor { fill: #fafaf9; stroke: #d6d3d1; stroke-width: 1.5; }
  .dg-grid { stroke: #eeece9; }
  .dg-edge { font-size: 12px; font-weight: 700; fill: #78716c; text-transform: uppercase; letter-spacing: .08em; }
  .dg-dot { stroke: #fff; stroke-width: 2.5; }
  .dg-initial { font-size: 14px; font-weight: 800; fill: #fff; }
  .dg-label { font-size: 12px; font-weight: 600; fill: #1f2937; paint-order: stroke; stroke: #fafaf9; stroke-width: 3px; }
  .dg-box { stroke: rgba(0,0,0,.18); }
  .dg-boxlabel { font-size: 12px; font-weight: 600; fill: #111827; }
  .dg-free-label { font-size: 13px; font-weight: 600; fill: #57534e; font-style: italic; }
  .dg-arrow { stroke: #57534e; stroke-width: 2; stroke-dasharray: 6 4; }
  .dg-arrowhead { fill: #57534e; }
  .dg-arrowlabel { font-size: 11px; fill: #57534e; paint-order: stroke; stroke: #fafaf9; stroke-width: 3px; }
  .dg-cabin { fill: #f8fafc; stroke: #cbd5e1; stroke-width: 2; }
  .dg-cockpit { fill: none; stroke: #94a3b8; stroke-width: 3; stroke-linecap: round; }
  .dg-exit rect { fill: #dc2626; } .dg-exit text { font-size: 8px; font-weight: 800; fill: #fff; letter-spacing: .03em; }
  .dg-zone { fill-opacity: .1; stroke-opacity: .55; stroke-width: 1.5; stroke-dasharray: 6 4; }
  .dg-zonelabel { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
  .cd { padding: 4px 4px 2px; }
  .cd-title { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: #9ca3af; }
  .cd-next { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; margin: 4px 0 12px; }
  .cd-nlabel { font-size: 18px; font-weight: 700; color: #111827; }
  .cd-big { font-size: 30px; font-weight: 800; color: #ea580c; font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
  .cd-list { list-style: none; margin: 0 !important; padding: 0 !important; position: relative; }
  .cd-list li { display: grid; grid-template-columns: 18px 1fr auto; grid-template-areas: 'dot l em' 'dot s em'; column-gap: 10px; padding: 7px 0; border-top: 1px solid #f3f4f6; margin: 0 !important; }
  .cd-list li::before { display: none !important; }
  .cd-dot { grid-area: dot; width: 12px; height: 12px; border-radius: 50%; border: 2px solid #d1d5db; margin-top: 4px; }
  .cd-l { grid-area: l; font-weight: 600; font-size: 14px; color: #1f2937; }
  .cd-list small { grid-area: s; font-size: 12px; color: #6b7280; }
  .cd-list em { grid-area: em; align-self: center; font-style: normal; font-size: 13px; font-weight: 700; color: #6b7280; font-variant-numeric: tabular-nums; }
  .cd-list li.next .cd-dot { border-color: #ea580c; background: #ea580c; box-shadow: 0 0 0 4px rgba(234,88,12,.15); }
  .cd-list li.next em { color: #ea580c; }
  .cd-list li.done .cd-l { color: #9ca3af; text-decoration: line-through; }
  .cd-list li.done .cd-dot { border-color: #22c55e; background: #22c55e; }
  .ag-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
  .ag-total { font-size: 13px; color: #6b7280; margin-top: 2px; }
  .ag-ctl { display: flex; gap: 6px; }
  .ag-btn { min-height: 36px; padding: 0 14px; border-radius: 999px; border: 0; background: #111827; color: #fff; font: 600 13px Outfit, system-ui, sans-serif; cursor: pointer; }
  .ag-btn.ghost { background: #f3f4f6; color: #111827; }
  .ag:not(.running) .ag-btn.ghost { display: none; }
  .ag.running .ag-btn[data-ag-do="start"] { display: none; }
  .ag-list { list-style: none; margin: 0 !important; padding: 0 !important; }
  .ag-list li { position: relative; display: flex; align-items: center; gap: 10px; padding: 9px 2px; border-top: 1px solid #f3f4f6; margin: 0 !important; }
  .ag-list li::before { display: none !important; }
  .ag-n { width: 22px; height: 22px; border-radius: 50%; background: #f3f4f6; color: #6b7280; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex: none; }
  .ag-l { flex: 1; font-size: 14px; font-weight: 600; color: #1f2937; }
  .ag-l small { display: block; font-size: 12px; font-weight: 400; color: #6b7280; }
  .ag-list em { font-style: normal; font-size: 13px; font-weight: 700; color: #6b7280; font-variant-numeric: tabular-nums; }
  .ag-bar { position: absolute; left: 0; right: 0; bottom: -1px; height: 3px; }
  .ag-bar b { display: block; height: 100%; width: 0; background: #ea580c; transition: width 1s linear; }
  .ag-list li.now .ag-n { background: #ea580c; color: #fff; }
  .ag-list li.now em { color: #ea580c; }
  .ag-list li.over em, .ag-list li.over .ag-n { color: #fff; }
  .ag-list li.over em { color: #dc2626; }
  .ag-list li.over .ag-n { background: #dc2626; }
  .ag-list li.over .ag-bar b { background: #dc2626; }
  .ag-list li.done .ag-l { color: #9ca3af; text-decoration: line-through; }
  .ag-list li.done .ag-n { background: #22c55e; color: #fff; }
  .lv[contenteditable="true"] .lv-dblk .dg-drag { cursor: grab; touch-action: none; }
  .dg-dragging { cursor: grabbing; opacity: .85; filter: drop-shadow(0 6px 10px rgba(0,0,0,.25)); }
  .dg-target rect { stroke: #111827 !important; stroke-width: 3 !important; }
  .dg-slice { stroke: #fff; stroke-width: 2; }
  .dg-legend { display: flex; flex-wrap: wrap; gap: 6px 12px; margin-top: 10px; font-size: 13px; color: #374151; }
  .dg-legend span { display: inline-flex; align-items: center; gap: 6px; }
  .dg-legend i { width: 12px; height: 12px; border-radius: 4px; display: inline-block; }
  .dg-note { margin: 8px 0 0 !important; font-size: 13px; color: #6b7280; }
  .dg-error { margin: 1rem 0 .3rem !important; font-size: 12px; color: #b45309; }
  .dg-pending { opacity: .5; }`;
  document.head.appendChild(css);

  window.NotesDiagrams = { enhance, seats, layout, countdown, chart, zonedToUtc };
})();
