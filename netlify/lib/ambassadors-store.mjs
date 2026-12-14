// Ambassador hub: the family's ambassador program (Netlify Blobs store "ambassadors").
//   meta            -> { template: [{ id, text }], faq: markdown }
//   amb/<id>        -> one ambassador: { id, name, platform, handle, contact, notes, member, active, joined, token,
//                       extra: [{ id, text }], months: { 'YYYY-MM': { tasks: [{ id, text, done, doneAt, doneBy }] } } }
//   tok/<token>     -> { id }   (the ambassador's personal link)
//   summary/<YYYY-MM> -> written once the monthly summary for Nicole has gone out
// A month's checklist is made from the template (plus the ambassador's extra tasks) the first time that month is
// looked at. Heads (hosts) manage everything; family can look; an ambassador with a personal link (or the family
// member it's linked to) can tick their own tasks.
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import { familyNames, isHostName } from './auth.mjs';
import { familyTimeZone } from './group-store.mjs';

const store = () => getStore({ name: 'ambassadors', consistency: 'strong' });
const MAX_TASKS = 30;
const MAX_AMBASSADORS = 200;
export const ID_RE = /^[a-f0-9]{16}$/;
export const TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

const err = (status, message) => Object.assign(new Error(message), { status });
const newId = () => crypto.randomBytes(8).toString('hex');
const newToken = () => crypto.randomBytes(18).toString('base64url');
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

export const isHead = (user) => !!user && !!user.host && user.name !== 'Guest';

// ---------- Time (family time zone) ----------
function localParts(now = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: familyTimeZone(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now));
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour') };
}
export const monthKey = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
export function thisMonth(now = Date.now()) { const p = localParts(now); return monthKey(p.y, p.m); }
export function prevMonth(key) { let [y, m] = key.split('-').map(Number); m -= 1; if (!m) { m = 12; y -= 1; } return monthKey(y, m); }
const daysIn = (key) => { const [y, m] = key.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

// How far through `key` we are (0..1): 1 for past months, 0 for future ones.
export function elapsed(key, now = Date.now()) {
  const cur = thisMonth(now);
  if (key < cur) return 1;
  if (key > cur) return 0;
  const p = localParts(now);
  return Math.min(1, (p.d - 1 + p.h / 24) / daysIn(key));
}

// On track / behind / not started / done, from tasks done vs. how much of the month has gone by.
export function statusOf(tasks, key, now = Date.now()) {
  const total = tasks.length, done = tasks.filter((t) => t.done).length;
  if (!total) return { code: 'none', label: 'No tasks', done, total };
  if (done === total) return { code: 'done', label: 'All done', done, total };
  const gone = elapsed(key, now);
  if (!done) return gone >= 0.5 ? { code: 'behind', label: 'Not started', done, total, late: true } : { code: 'idle', label: 'Not started', done, total };
  return done / total + 0.15 >= gone ? { code: 'ok', label: 'On track', done, total } : { code: 'behind', label: 'Behind', done, total };
}

// ---------- Storage helpers ----------
async function getMeta() {
  const m = await store().get('meta', { type: 'json' });
  return { template: (m && Array.isArray(m.template)) ? m.template : [], faq: (m && m.faq) || '' };
}
async function setMeta(fn) {
  for (let i = 0; i < 6; i++) {
    const entry = await store().getWithMetadata('meta', { type: 'json' });
    const cur = entry && entry.data ? entry.data : { template: [], faq: '' };
    const next = fn({ template: cur.template || [], faq: cur.faq || '' });
    const r = entry ? await store().setJSON('meta', next, { onlyIfMatch: entry.etag }) : await store().setJSON('meta', next, { onlyIfNew: true });
    if (r.modified) return next;
  }
  throw err(409, 'Someone else was saving. Try again.');
}

async function readAmb(id) {
  if (!ID_RE.test(id || '')) return null;
  return store().getWithMetadata(`amb/${id}`, { type: 'json' });
}

// Change one ambassador with retries when two people save at once. `fn` gets (amb, meta) and may throw.
async function changeAmb(id, fn) {
  for (let i = 0; i < 6; i++) {
    const entry = await readAmb(id);
    if (!entry || !entry.data) throw err(404, 'That ambassador is gone.');
    const meta = await getMeta();
    const amb = entry.data;
    const out = fn(amb, meta);
    const r = await store().setJSON(`amb/${id}`, amb, { onlyIfMatch: entry.etag });
    if (r.modified) return out === undefined ? amb : out;
  }
  throw err(409, 'Someone else was saving. Try again.');
}

// Makes the month's checklist from the template + extra tasks if it doesn't exist yet. Returns true if it changed.
function ensureMonth(amb, meta, key) {
  amb.months = amb.months || {};
  if (amb.months[key]) return false;
  if (!amb.active) return false;
  const tasks = [...meta.template, ...(amb.extra || [])].slice(0, MAX_TASKS).map((t) => ({ id: newId(), text: t.text, done: false }));
  amb.months[key] = { tasks, created: new Date().toISOString() };
  return true;
}

async function listAll() {
  const { blobs } = await store().list({ prefix: 'amb/' });
  const out = [];
  for (const b of blobs) {
    const e = await store().getWithMetadata(b.key, { type: 'json' });
    if (e && e.data) out.push({ amb: e.data, etag: e.etag, key: b.key });
  }
  return out;
}

// ---------- Shapes sent to the page ----------
function publicAmb(amb, key, viewer, now) {
  const month = (amb.months || {})[key];
  const tasks = month ? month.tasks : [];
  const months = Object.keys(amb.months || {}).sort().reverse();
  return {
    id: amb.id, name: amb.name, platform: amb.platform, handle: amb.handle, contact: isHead(viewer) ? amb.contact : '',
    notes: amb.notes || '', member: amb.member || '', active: !!amb.active, joined: amb.joined, extra: amb.extra || [],
    tasks, status: statusOf(tasks, key, now),
    history: months.map((k) => ({ month: k, ...statusOf(amb.months[k].tasks, k, now) })),
    canTick: canTick(viewer, amb),
    token: isHead(viewer) ? amb.token : undefined
  };
}
const canTick = (user, amb) => isHead(user) || (!!amb.member && !!user && user.name === amb.member);

// ---------- Family API ----------
export async function overview(user, key, now = Date.now()) {
  const cur = thisMonth(now);
  if (!MONTH_RE.test(key || '')) key = cur;
  if (key > cur) key = cur;
  const meta = await getMeta();
  const all = await listAll();
  const ambassadors = [];
  for (const { amb, etag, key: k } of all) {
    // Only the current month is filled in automatically; older months stay as they were.
    if (key === cur && amb.active && !(amb.months || {})[key]) {
      ensureMonth(amb, meta, key);
      const r = await store().setJSON(k, amb, { onlyIfMatch: etag });
      if (!r.modified) { const again = await readAmb(amb.id); if (again && again.data) Object.assign(amb, again.data); }
    }
    ambassadors.push(publicAmb(amb, key, user, now));
  }
  ambassadors.sort((a, b) => a.name.localeCompare(b.name));
  const months = [...new Set(all.flatMap(({ amb }) => Object.keys(amb.months || {})).concat(cur))].sort().reverse();
  return { month: key, current: cur, elapsed: elapsed(key, now), months, head: isHead(user), me: user.name, template: meta.template, faq: meta.faq, ambassadors, people: familyNames() };
}

export async function detail(user, id, now = Date.now()) {
  const e = await readAmb(id);
  if (!e || !e.data) throw err(404, 'That ambassador is gone.');
  const key = thisMonth(now);
  const amb = e.data;
  const out = publicAmb(amb, key, user, now);
  out.months = Object.keys(amb.months || {}).sort().reverse().map((k) => ({ month: k, tasks: amb.months[k].tasks, status: statusOf(amb.months[k].tasks, k, now) }));
  return out;
}

function cleanFields(input, amb) {
  if (input.name !== undefined) { const n = clip(input.name, 60); if (!n) throw err(400, 'Give the ambassador a name.'); amb.name = n; }
  if (input.platform !== undefined) amb.platform = clip(input.platform, 40);
  if (input.handle !== undefined) amb.handle = clip(input.handle, 80);
  if (input.contact !== undefined) amb.contact = clip(input.contact, 200);
  if (input.notes !== undefined) amb.notes = String(input.notes || '').slice(0, 2000);
  if (input.member !== undefined) amb.member = familyNames().includes(input.member) ? input.member : '';
  if (input.active !== undefined) amb.active = !!input.active;
  if (input.joined !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(input.joined)) amb.joined = input.joined;
  if (input.extra !== undefined) {
    amb.extra = (Array.isArray(input.extra) ? input.extra : []).map((t) => (typeof t === 'string' ? { text: t } : t))
      .map((t) => ({ id: ID_RE.test(t.id || '') ? t.id : newId(), text: clip(t.text, 140) })).filter((t) => t.text).slice(0, 10);
  }
}

export async function createAmbassador(user, input, now = Date.now()) {
  if (!isHead(user)) throw err(403, 'Only the heads can add ambassadors.');
  const { blobs } = await store().list({ prefix: 'amb/' });
  if (blobs.length >= MAX_AMBASSADORS) throw err(409, 'That is a lot of ambassadors already.');
  const p = localParts(now);
  const amb = { id: newId(), name: '', platform: '', handle: '', contact: '', notes: '', member: '', active: true,
    joined: `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`, token: newToken(), extra: [], months: {},
    createdBy: user.name, createdAt: new Date(now).toISOString() };
  cleanFields({ ...input, name: input.name === undefined ? '' : input.name }, amb);
  ensureMonth(amb, await getMeta(), thisMonth(now));
  await store().setJSON(`amb/${amb.id}`, amb, { onlyIfNew: true });
  await store().setJSON(`tok/${amb.token}`, { id: amb.id });
  return publicAmb(amb, thisMonth(now), user, now);
}

export async function updateAmbassador(user, id, input, now = Date.now()) {
  if (!isHead(user)) throw err(403, 'Only the heads can change ambassadors.');
  const key = thisMonth(now);
  const amb = await changeAmb(id, (a, meta) => {
    const hadExtra = JSON.stringify(a.extra || []);
    cleanFields(input, a);
    ensureMonth(a, meta, key);
    // New extra tasks also land in this month's list (removed ones stay if already ticked).
    if (input.extra !== undefined && JSON.stringify(a.extra) !== hadExtra && a.months[key]) {
      const have = new Set(a.months[key].tasks.map((t) => t.text));
      a.extra.forEach((t) => { if (!have.has(t.text) && a.months[key].tasks.length < MAX_TASKS) a.months[key].tasks.push({ id: newId(), text: t.text, done: false }); });
    }
  });
  return publicAmb(amb, key, user, now);
}

export async function deleteAmbassador(user, id) {
  if (!isHead(user)) throw err(403, 'Only the heads can remove ambassadors.');
  const e = await readAmb(id);
  if (!e || !e.data) return;
  await store().delete(`amb/${id}`);
  if (e.data.token) await store().delete(`tok/${e.data.token}`);
}

export async function resetToken(user, id) {
  if (!isHead(user)) throw err(403, 'Only the heads can change personal links.');
  let old = '';
  const token = newToken();
  await changeAmb(id, (a) => { old = a.token; a.token = token; });
  if (old) await store().delete(`tok/${old}`);
  await store().setJSON(`tok/${token}`, { id });
  return token;
}

function tick(amb, key, taskId, done, by, now) {
  const month = (amb.months || {})[key];
  const task = month && month.tasks.find((t) => t.id === taskId);
  if (!task) throw err(404, 'That task is gone. Reload the page.');
  task.done = !!done;
  task.doneAt = done ? new Date(now).toISOString() : null;
  task.doneBy = done ? by : null;
}

export async function toggleTask(user, id, key, taskId, done, now = Date.now()) {
  const e = await readAmb(id);
  if (!e || !e.data) throw err(404, 'That ambassador is gone.');
  if (!canTick(user, e.data)) throw err(403, 'Only the heads (or the ambassador) can tick these.');
  const k = MONTH_RE.test(key || '') ? key : thisMonth(now);
  const amb = await changeAmb(id, (a, meta) => { if (k === thisMonth(now)) ensureMonth(a, meta, k); tick(a, k, taskId, done, user.name, now); });
  return publicAmb(amb, k, user, now);
}

export async function setTemplate(user, tasks, now = Date.now()) {
  if (!isHead(user)) throw err(403, 'Only the heads can change the monthly tasks.');
  const list = (Array.isArray(tasks) ? tasks : []).map((t) => (typeof t === 'string' ? { text: t } : t))
    .map((t) => ({ id: ID_RE.test(t && t.id || '') ? t.id : newId(), text: clip(t && t.text, 140) })).filter((t) => t.text).slice(0, 20);
  const meta = await setMeta((m) => ({ ...m, template: list }));
  // Add brand-new template tasks to this month's lists too, so a change shows up right away.
  const key = thisMonth(now);
  for (const { amb } of await listAll()) {
    if (!amb.active || !(amb.months || {})[key]) continue;
    const have = new Set(amb.months[key].tasks.map((t) => t.text));
    if (!list.some((t) => !have.has(t.text))) continue;
    await changeAmb(amb.id, (a) => {
      const now2 = new Set(a.months[key].tasks.map((t) => t.text));
      list.forEach((t) => { if (!now2.has(t.text) && a.months[key].tasks.length < MAX_TASKS) a.months[key].tasks.push({ id: newId(), text: t.text, done: false }); });
    });
  }
  return meta.template;
}

export async function setFaq(user, markdown) {
  if (!isHead(user)) throw err(403, 'Only the heads can change the post ideas.');
  return (await setMeta((m) => ({ ...m, faq: String(markdown || '').slice(0, 8000) }))).faq;
}

// ---------- Personal link (no family login) ----------
async function byToken(token) {
  if (!TOKEN_RE.test(token || '')) throw err(404, 'This link is not valid any more. Ask Vicky for a new one.');
  const t = await store().get(`tok/${token}`, { type: 'json' });
  const e = t && await readAmb(t.id);
  if (!e || !e.data || e.data.token !== token) throw err(404, 'This link is not valid any more. Ask Vicky for a new one.');
  return e.data;
}

export async function personal(token, now = Date.now()) {
  let amb = await byToken(token);
  const key = thisMonth(now);
  if (amb.active && !(amb.months || {})[key]) amb = await changeAmb(amb.id, (a, meta) => { ensureMonth(a, meta, key); });
  const meta = await getMeta();
  const tasks = ((amb.months || {})[key] || { tasks: [] }).tasks;
  return { name: amb.name, platform: amb.platform, handle: amb.handle, month: key, elapsed: elapsed(key, now), active: !!amb.active,
    tasks, status: statusOf(tasks, key, now), faq: meta.faq };
}

export async function personalTick(token, taskId, done, now = Date.now()) {
  const amb = await byToken(token);
  const key = thisMonth(now);
  await changeAmb(amb.id, (a, meta) => {
    if (a.token !== token) throw err(404, 'This link is not valid any more.');
    ensureMonth(a, meta, key);
    tick(a, key, taskId, done, `${a.name} (own link)`, now);
  });
  return personal(token, now);
}

// ---------- Monthly summary for Nicole ----------
// Run by the scheduler. Once the family's month has turned (from 8 am on), writes last month's summary note
// (owned by Nicole, shared with Victoria and Gabriel) and pings Nicole. A blob guard makes it happen only once.
export async function monthlySummary({ createNote, sendPush }, now = Date.now()) {
  const p = localParts(now);
  if (p.h < 8) return null;
  const key = prevMonth(thisMonth(now));
  if (await store().get(`summary/${key}`)) return null;
  const rows = (await listAll()).map(({ amb }) => ({ amb, month: (amb.months || {})[key] })).filter((r) => r.month && r.month.tasks.length);
  if (!rows.length) return null;
  const claim = await store().setJSON(`summary/${key}`, { at: new Date(now).toISOString() }, { onlyIfNew: true });
  if (!claim.modified) return null;

  const names = familyNames();
  const ownerName = names.includes('Nicole') ? 'Nicole' : (names.find((n) => isHostName(n)) || names[0]);
  const stats = rows.map(({ amb, month }) => {
    const done = month.tasks.filter((t) => t.done).length;
    return { name: amb.name, platform: amb.platform, done, total: month.tasks.length, pct: Math.round(done / month.tasks.length * 100), missed: month.tasks.filter((t) => !t.done).map((t) => t.text) };
  }).sort((a, b) => b.pct - a.pct || b.done - a.done || a.name.localeCompare(b.name));
  const label = new Date(`${key}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const top = stats[0];
  const behind = stats.filter((s) => s.pct < 100);
  const totalDone = stats.reduce((a, s) => a + s.done, 0), totalAll = stats.reduce((a, s) => a + s.total, 0);
  const cell = (s) => String(s).replace(/\|/g, '\\|');
  const md = [
    `# Ambassadors · ${label}`,
    '',
    `**${totalDone} of ${totalAll} tasks done** across ${stats.length} ambassador${stats.length === 1 ? '' : 's'}.`,
    '',
    `**Top ambassador:** ${top.name}${top.platform ? ` (${top.platform})` : ''} with ${top.done}/${top.total} done.`,
    '',
    '| Ambassador | Done | % |',
    '| --- | --- | --- |',
    ...stats.map((s) => `| ${cell(s.name)} | ${s.done}/${s.total} | ${s.pct}% |`),
    '',
    '## Who fell behind',
    '',
    ...(behind.length ? behind.map((s) => `- **${s.name}**: missed ${s.missed.slice(0, 4).join(', ')}${s.missed.length > 4 ? ` and ${s.missed.length - 4} more` : ''}`) : ['Nobody. Everyone finished everything!']),
    '',
    'Full details are in [Ambassadors](/ambassadors/?month=' + key + ').'
  ].join('\n');
  const owner = { name: ownerName };
  const share = ['Victoria', 'Gabriel'].filter((n) => names.includes(n) && n !== ownerName);
  const { note } = await createNote(owner, { title: `Ambassadors · ${label}`, markdown: md, shared: false, sharedWith: share, source: 'ai' });
  try {
    await sendPush([ownerName], { title: `Ambassador summary for ${label}`, body: `${totalDone}/${totalAll} tasks done · top: ${top.name}`, url: `/notes/?id=${note.id}` }, { kind: 'other' });
  } catch (e) {
    console.error('Ambassador summary push failed:', e.message);
  }
  return note;
}
