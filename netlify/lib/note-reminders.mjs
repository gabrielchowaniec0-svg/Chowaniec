// Reminders and countdowns that live inside notes.
//
// Reminder line (usually a checklist item):   - [ ] @Nicole Check in for the flight ⏰ 2026-12-19 08:00
//   - The time is in the family's time zone (FAMILY_TIMEZONE). @names (nicknames work) say who is pinged;
//     no @name pings the note's owner; @family / @everyone pings everyone who can open the note.
//   - A checklist reminder that is still unticked is sent again every 2 hours, 3 times at most.
// Countdown block:   ```countdown {"title":"Kraków trip","events":[{"label":"Check-in opens","at":"2026-12-19 08:00"}]} ```
//
// Each note's reminders are kept in the "note-reminders" store (key r/<noteId>) whenever the note is saved;
// the scheduler sends the ones that are due. upcomingFor(user) feeds the "Coming up" card on the home page.
import { getStore } from '@netlify/blobs';
import { createHash } from 'node:crypto';
import { resolveName, familyNames } from './auth.mjs';
import { familyTimeZone } from './group-store.mjs';
import { sendPush } from './push.mjs';
import { listVisible, readNote, canView, taskItems } from './notes-store.mjs';

const store = () => getStore({ name: 'note-reminders', consistency: 'strong' });
const NUDGE_MS = 2 * 3600 * 1000;
const MAX_SENDS = 3;
const TOO_LATE_MS = 6 * 3600 * 1000;     // a reminder written for a time long past is not sent
export const WHEN_RE = /⏰\s*(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2})/;

function zoneOffset(ms, zone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms));
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - Math.floor(ms / 1000) * 1000;
}

// "2026-12-19", "8:00" in `zone` -> UTC ms (NaN if not a real date/time).
export function zonedToUtc(date, time, zone) {
  let tz = zone;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch (e) { tz = familyTimeZone(); }
  const [y, m, d] = String(date).split('-').map(Number);
  const [H, M] = String(time || '00:00').split(':').map(Number);
  if (!y || !m || !d || H > 23 || M > 59) return NaN;
  const guess = Date.UTC(y, m - 1, d, H, M);
  let utc = guess - zoneOffset(guess, tz);
  utc = guess - zoneOffset(utc, tz);
  return utc;
}

const plain = (s) => String(s || '').replace(/^\s*([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, '').replace(WHEN_RE, '').replace(/@[\p{L}][\p{L}\p{N}_-]*/gu, '')
  .replace(/[*_`~#>]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

// Who a line pings: its @names (nicknames resolved), or everyone who can open the note, or the owner.
function peopleFor(line, note) {
  const tags = [...line.matchAll(/@([\p{L}][\p{L}\p{N}_-]*)/gu)].map((m) => m[1]);
  if (tags.some((t) => /^(family|everyone|all)$/i.test(t))) return familyNames().filter((n) => canView({ name: n }, note));
  const named = [...new Set(tags.map(resolveName).filter(Boolean))].filter((n) => canView({ name: n }, note));
  return named.length ? named : [note.owner];
}

// Every reminder line in a note.
export function parseReminders(note) {
  const out = [];
  const zone = familyTimeZone();
  let inFence = false;
  String(note.markdown || '').split('\n').forEach((line) => {
    if (/^\s{0,3}(```|~~~)/.test(line)) { inFence = !inFence; return; }
    if (inFence) return;
    const m = line.match(WHEN_RE);
    if (!m) return;
    const at = zonedToUtc(m[1], m[2], zone);
    if (!Number.isFinite(at)) return;
    const box = line.match(/^\s*([-*+]|\d+[.)])\s+\[([ xX])\]/);
    const text = plain(line) || 'Reminder';
    const id = createHash('sha1').update(`${text}|${m[1]} ${m[2]}`).digest('hex').slice(0, 16);
    out.push({ id, text, at, people: peopleFor(line, note), checklist: !!box, done: !!box && box[2] !== ' ' });
  });
  return out;
}

// Every countdown event in a note: [{ at, label, title }].
export function parseCountdowns(note) {
  const out = [];
  const re = /```(countdown|diagram)[^\n]*\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(String(note.markdown || '')))) {
    let spec;
    try { spec = JSON.parse(m[2]); } catch (e) { continue; }
    if (!spec || (m[1] === 'diagram' && spec.type !== 'countdown') || !Array.isArray(spec.events)) continue;
    spec.events.slice(0, 40).forEach((ev) => {
      const w = String(ev && ev.at || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2})/);
      if (!w) return;
      const at = zonedToUtc(w[1], w[2], ev.zone || spec.zone || familyTimeZone());
      if (Number.isFinite(at)) out.push({ at, label: String(ev.label || 'Event').slice(0, 120), title: String(spec.title || '').slice(0, 120) });
    });
  }
  return out;
}

// Called whenever a note is saved: keeps the note's reminder list (with what was already sent) up to date.
export async function syncNoteReminders(note, now = Date.now()) {
  const key = `r/${note.id}`;
  const items = parseReminders(note);
  const entry = await store().getWithMetadata(key, { type: 'json' });
  if (!items.length) { if (entry) await store().delete(key); return; }
  const old = new Map(((entry && entry.data && entry.data.items) || []).map((i) => [i.id, i]));
  const next = items.map((i) => {
    const was = old.get(i.id);
    const sent = was ? was.sent : 0;
    let nextAt = was ? was.nextAt : i.at;
    if (!was && i.at < now - TOO_LATE_MS) nextAt = null;          // written for a time long past
    if (i.done) nextAt = null;                                    // ticked off: no more nudges
    else if (was && was.done && !i.done && sent < MAX_SENDS) nextAt = Math.max(i.at, now + 60000);
    return { ...i, sent, nextAt };
  });
  const data = { noteId: note.id, title: note.title, items: next };
  await store().setJSON(key, data);
  await bumpNext(next);
}

export async function dropNoteReminders(id) {
  try { await store().delete(`r/${id}`); } catch (e) { /* nothing kept */ }
}

async function bumpNext(items) {
  const soonest = Math.min(...items.map((i) => i.nextAt || Infinity));
  if (!Number.isFinite(soonest)) return;
  const meta = await store().get('meta/next', { type: 'json' });
  if (!meta || meta.at > soonest) await store().setJSON('meta/next', { at: soonest });
}

// Called by the scheduler every minute.
export async function sendDueNoteReminders(now = Date.now()) {
  const meta = await store().get('meta/next', { type: 'json' });
  if (meta && meta.at > now) return 0;
  const { blobs } = await store().list({ prefix: 'r/' });
  let sent = 0, soonest = Infinity;
  for (const b of blobs) {
    const entry = await store().getWithMetadata(b.key, { type: 'json' });
    if (!entry || !entry.data) continue;
    const data = entry.data;
    const due = data.items.filter((i) => i.nextAt && i.nextAt <= now);
    data.items.forEach((i) => { if (i.nextAt && i.nextAt > now) soonest = Math.min(soonest, i.nextAt); });
    if (!due.length) continue;
    // Claim them first, so two scheduler runs never send the same reminder twice.
    due.forEach((i) => {
      i.sent += 1;
      i.nextAt = i.checklist && !i.done && i.sent < MAX_SENDS ? now + NUDGE_MS : null;
      if (i.nextAt) soonest = Math.min(soonest, i.nextAt);
    });
    const claim = await store().setJSON(b.key, data, { onlyIfMatch: entry.etag });
    if (!claim.modified) continue;
    for (const i of due) {
      try {
        await sendPush(i.people, {
          title: (i.sent > 1 ? 'Still to do: ' : '⏰ ') + i.text.slice(0, 90),
          body: `From “${data.title}”` + (i.checklist ? (i.sent > 1 ? ' · tick it off when it’s done' : ' · tap to open and tick it off') : ''),
          url: `/notes/?id=${data.noteId}`, tag: `note-rem-${i.id}`
        }, { kind: 'other' });
        sent++;
      } catch (e) {
        console.error('Note reminder failed:', e.message);
      }
    }
  }
  if (Number.isFinite(soonest)) await store().setJSON('meta/next', { at: soonest });
  else await store().delete('meta/next');
  return sent;
}

// What's coming up for `user` in their notes: countdown events and their reminders from 3 hours ago to `days` ahead.
export async function upcomingFor(user, now = Date.now(), days = 4) {
  const from = now - 3 * 3600 * 1000, to = now + days * 86400000;
  const out = [];
  for (const note of await listVisible(user)) {
    const md = String(note.markdown || '');
    if (!md.includes('⏰') && !md.includes('countdown')) continue;
    parseCountdowns(note).forEach((c) => { if (c.at >= from && c.at <= to) out.push({ kind: 'countdown', at: c.at, label: c.label, group: c.title || note.title, noteId: note.id, noteTitle: note.title }); });
    parseReminders(note).forEach((r) => {
      if (r.at < from || r.at > to || (r.done && r.at < now)) return;
      if (!r.people.includes(user.name) && note.owner !== user.name) return;
      out.push({ kind: 'reminder', at: r.at, label: r.text, done: r.done, people: r.people, noteId: note.id, noteTitle: note.title });
    });
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 30);
}

// For "Keep on this device": ids of notes with a countdown or reminders (trip notes and the like).
export async function pinnedNoteIds(user) {
  return (await listVisible(user)).filter((n) => /⏰|```countdown|"type"\s*:\s*"countdown"/.test(String(n.markdown || ''))).map((n) => n.id);
}

// "Just my tasks": every checklist item across the notes this person can open that is theirs —
// @them (or @family), "Them: ..." / "**Them**: ..." (the meeting recap format), or any item in their own private notes.
export async function tasksFor(user, { includeDone = false } = {}) {
  const out = [];
  const me = user.name;
  for (const note of await listVisible(user)) {
    const md = String(note.markdown || '');
    if (!md.includes('[')) continue;
    const privateMine = note.owner === me && !note.shared && !(note.sharedWith || []).length;
    taskItems(md).forEach((item, index) => {
      if (item.checked && !includeDone) return;
      const text = item.text;
      const tags = [...text.matchAll(/@([\p{L}][\p{L}\p{N}_-]*)/gu)].map((m) => m[1]);
      const lead = (text.match(/^\**([\p{L}][\p{L}\p{N} &,_-]{0,40}?)\**\s*:/u) || [])[1];
      const leadNames = lead ? lead.split(/\s*(?:,|&|and)\s*/).map((w) => (/^(everyone|all|family)$/i.test(w) ? me : resolveName(w))) : [];
      const tagged = tags.some((t) => /^(family|everyone|all)$/i.test(t) || resolveName(t) === me);
      const mine = tagged || leadNames.includes(me) || (privateMine && !tags.length && !lead);
      if (!mine) return;
      const w = text.match(WHEN_RE);
      out.push({ noteId: note.id, noteTitle: note.title, index, text, checked: item.checked,
        due: w ? zonedToUtc(w[1], w[2], familyTimeZone()) : null, updatedAt: note.updatedAt });
    });
  }
  // Soonest due first, then the most recently changed notes.
  return out.sort((a, b) => (a.due || Infinity) - (b.due || Infinity) || String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 200);
}

// Family-local date and time ("2026-12-19", "08:00") for a UTC instant.
export function localParts(ms, zone = familyTimeZone()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}` };
}

// Reminders (the person's own, or @family) and countdown moments from notes between two instants, for the Calendar.
export async function noteItemsBetween(user, fromMs, toMs) {
  const out = [];
  for (const note of await listVisible(user)) {
    const md = String(note.markdown || '');
    if (!md.includes('⏰') && !md.includes('countdown')) continue;
    parseCountdowns(note).forEach((c, i) => {
      if (c.at < fromMs || c.at > toMs) return;
      out.push({ kind: 'countdown', id: `cd-${note.id}-${i}`, at: c.at, ...localParts(c.at), title: c.label, sub: c.title || note.title, noteId: note.id, url: `/notes/?id=${note.id}` });
    });
    parseReminders(note).forEach((r) => {
      if (r.at < fromMs || r.at > toMs) return;
      if (!r.people.includes(user.name) && note.owner !== user.name) return;
      out.push({ kind: 'reminder', id: `rm-${r.id}`, at: r.at, ...localParts(r.at), title: r.text, sub: note.title, done: r.done, people: r.people, noteId: note.id, url: `/notes/?id=${note.id}` });
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

export { readNote };
