// Chowaniec shared calendar API. Events are for one of the group chats' audiences (see ../lib/rooms.mjs).
//   GET ?from=YYYY-MM-DD&to=YYYY-MM-DD -> { events, today }   events the caller can see (default: next 90 days)
//   GET ?id=<id>                        -> { event }
//   POST { title, date, time?, endTime?, location?, notes?, room?, remind? } -> { event }   (notifies the audience)
//   PUT { id, ...changed fields }       -> { event }   (the person who added it, or a host)
//   POST { action: 'rsvp', id, response: 'going'|'maybe'|'no'|'' } -> { event, clashes }
//   (create and change also return { clashes }: events at the same time the person is going to)
//   DELETE ?id=<id>                     -> { ok }
//   GET ?from&to&linked=1               -> also { linked: [{ kind: 'reminder'|'countdown'|'video', id, date, time, title, sub, url }] }
//   POST { action: 'to-note', id, noteId? } -> { noteId, url }   new "Plan: <event>" note, or a ⏰ line added to a note
import { getUser, json } from '../lib/auth.mjs';
import { createEvent, updateEvent, rsvpEvent, checkinEvent, clashesFor, deleteEvent, getEvent, listEvents, canSee, todayLocal, addDays, isEventId, describeWhen } from '../lib/calendar-store.mjs';
import { noteItemsBetween, zonedToUtc, syncNoteReminders } from '../lib/note-reminders.mjs';
import { cardsDueBetween } from '../lib/board-store.mjs';
import { familyTimeZone } from '../lib/group-store.mjs';
import { readNote, canEdit, createNote, writeNote, ID_PATTERN } from '../lib/notes-store.mjs';

// Things from Notes and the Content board that belong on the calendar (read-only here; they open where they live).
async function linkedItems(user, from, to) {
  const zone = familyTimeZone();
  const [notes, cards] = await Promise.all([
    noteItemsBetween(user, zonedToUtc(from, '00:00', zone), zonedToUtc(to, '23:59', zone) + 59999).catch(() => []),
    cardsDueBetween(from, to).catch(() => [])
  ]);
  return notes.map(({ kind, id, date, time, title, sub, url, done, people }) => ({ kind, id, date, time, title, sub, url, done: !!done, people: people || [] }))
    .concat(cards.filter((c) => c.column !== 'posted').map((c) => ({ kind: 'video', id: `vd-${c.id}`, date: c.due, time: null, title: c.title, sub: `${c.columnName} · ${c.channel}`, url: `/board/?card=${c.id}`, people: c.people })));
}

// "Add to a note": a new "Plan: <event>" note (details, countdown, to-dos), or a reminder line in a note.
async function eventToNote(user, event, noteId) {
  const at = `${event.date} ${event.time || '09:00'}`;
  if (noteId) {
    if (!ID_PATTERN.test(noteId)) throw Object.assign(new Error('Invalid note.'), { status: 400 });
    for (let i = 0; i < 3; i++) {
      const found = await readNote(noteId);
      if (!found || !canEdit(user, found.note)) throw Object.assign(new Error('You can’t edit that note.'), { status: 403 });
      const line = `- [ ] ${event.title}${event.location ? ` (${event.location})` : ''} ⏰ ${at}`;
      const r = await writeNote(user, found, { markdown: `${found.note.markdown.trimEnd()}\n${/(^|\n)\s*[-*] /.test(found.note.markdown.slice(-400)) ? '' : '\n'}${line}\n` });
      if (r.error) throw Object.assign(new Error(r.error), { status: r.status || 403 });
      if (r.note) { await syncNoteReminders(r.note).catch(() => {}); return { note: r.note, created: false }; }
    }
    throw Object.assign(new Error('Someone else is editing that note. Try again.'), { status: 409 });
  }
  const md = [`# Plan: ${event.title}`, '', `**When:** ${describeWhen(event)}${event.location ? `  \n**Where:** ${event.location}` : ''}`, '',
    '```countdown', JSON.stringify({ title: event.title, events: [{ label: event.title, at }] }), '```', '',
    '## To do', '', '- [ ] ', '', ...(event.notes ? ['## Details', '', event.notes, ''] : []), `[Calendar event](/calendar/?event=${event.id})`, ''].join('\n');
  const { note } = await createNote(user, { title: `Plan: ${event.title}`.slice(0, 200), markdown: md, shared: false });
  await syncNoteReminders(note).catch(() => {});
  return { note, created: true };
}

export default async (req) => {
  const user = await getUser(req);
  if (!user) return json(401, { error: 'Please sign in again.' });
  const url = new URL(req.url);
  try {
    if (req.method === 'GET') {
      const id = url.searchParams.get('id');
      if (id) {
        const event = isEventId(id) ? await getEvent(id) : null;
        return event && canSee(user, event) ? json(200, { event }) : json(404, { error: 'Event not found.' });
      }
      const today = todayLocal().date;
      const date = /^\d{4}-\d{2}-\d{2}$/;
      const from = date.test(url.searchParams.get('from') || '') ? url.searchParams.get('from') : today;
      const to = date.test(url.searchParams.get('to') || '') ? url.searchParams.get('to') : addDays(from, 90);
      const events = await listEvents(user, from, to);
      if (url.searchParams.get('linked')) return json(200, { events, today, linked: await linkedItems(user, from, to) });
      return json(200, { events, today });
    }
    if (req.method === 'DELETE') {
      await deleteEvent(user, url.searchParams.get('id') || '');
      return json(200, { ok: true });
    }
    let body;
    try {
      body = await req.json();
    } catch (e) {
      return json(400, { error: 'Invalid request.' });
    }
    if (req.method === 'POST' && body.action === 'checkin') {
      return json(200, { event: await checkinEvent(user, String(body.id || ''), String(body.status || '')) });
    }
    if (req.method === 'POST' && body.action === 'to-note') {
      const event = isEventId(String(body.id || '')) ? await getEvent(String(body.id)) : null;
      if (!event || !canSee(user, event)) return json(404, { error: 'Event not found.' });
      const { note, created } = await eventToNote(user, event, body.noteId ? String(body.noteId) : '');
      return json(200, { noteId: note.id, title: note.title, created, url: `/notes/?id=${note.id}` });
    }
    if (req.method === 'POST' && body.action === 'rsvp') {
      const event = await rsvpEvent(user, String(body.id || ''), String(body.response || ''));
      return json(200, { event, clashes: body.response === 'going' ? await clashesFor(user, event) : [] });
    }
    if (req.method === 'POST') {
      const event = await createEvent(user, body);
      return json(200, { event, clashes: await clashesFor(user, event) });
    }
    if (req.method === 'PUT') {
      const event = await updateEvent(user, String(body.id || ''), body);
      return json(200, { event, clashes: await clashesFor(user, event) });
    }
    return json(405, { error: 'Method not allowed' });
  } catch (err) {
    if (err.status) return json(err.status, { error: err.message });
    console.error('Calendar error:', err);
    return json(500, { error: 'Something went wrong. Please try again.' });
  }
};
