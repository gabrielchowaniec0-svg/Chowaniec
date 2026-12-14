// Chowaniec Notes API (Markdown notes saved with Netlify Blobs).
//   GET    /.netlify/functions/notes             -> { notes: [summary...] } visible to the caller
//   GET    /.netlify/functions/notes?id=<id>     -> { note, etag }
//   POST   { title, markdown, shared, source?, meetingCode? }  -> { note, etag }
//   PUT    { id, title?, markdown?, shared?, sharedWith?, lockEdit?, lockCheck?, etag? } -> { note, etag }  (409 if etag is stale)
//   PUT    { id, action: 'toggle', index, checked, text? }     -> { note, etag }  tick/untick one checklist item
//   DELETE /.netlify/functions/notes?id=<id>     -> { ok: true }
//   GET    ?versions=<id> -> { versions: [{ key, at, by, via, title, chars }] }   ?version=<id>&key=<key> -> { version }
//   GET    ?comments=<id> -> { comments }   POST { action:'comment', id, text, anchor }   PUT { action:'comment-resolve'|'comment-delete', id, commentId, resolved? }
//   PUT    { id, approve: true|false }  approve (locks editing) / remove approval — owner or host
//   GET    ?backlinks=<id> -> { notes: [{ id, title }] }  notes that link here with [[Title]]
//   GET    /.netlify/functions/notes?mytasks=1   -> { items: [{ noteId, noteTitle, index, text, due }] }  (open tasks that are mine)
//   GET    /.netlify/functions/notes?upcoming=1  -> { zone, items: [{ kind, at, label, noteId, noteTitle }] }  (home "Coming up")
// Reminders (⏰ lines) and countdowns inside notes are kept up to date on every save (../lib/note-reminders.mjs).
// Permission rules live in ../lib/notes-store.mjs.
import { getUser, json } from '../lib/auth.mjs';
import {
  ID_PATTERN, MAX_MARKDOWN, store, canView, canEdit, canDelete, summary, readNote, listVisible, createNote, writeNote, toggleTask
} from '../lib/notes-store.mjs';
import { sendPush } from '../lib/push.mjs';
import { syncNoteReminders, dropNoteReminders, upcomingFor, pinnedNoteIds, tasksFor } from '../lib/note-reminders.mjs';
import { familyTimeZone } from '../lib/group-store.mjs';
import { recordVersion, listVersions, getVersion, dropExtras, listComments, addComment, changeComment } from '../lib/note-extras.mjs';

async function keepVersion(note, user, via) {
  try { await recordVersion(note, user.name, via); } catch (e) { console.error('Version save failed:', e.message); }
}
const mayManage = (user, note) => note.owner === user.name || !!user.host;

async function syncReminders(note) {
  try { await syncNoteReminders(note); } catch (e) { console.error('Note reminders sync failed:', e.message); }
}

// Tells people who were just added to a note's "shared with" list.
async function announceShare(user, before, note) {
  const added = (note.sharedWith || []).filter((n) => !(before || []).includes(n));
  if (!added.length) return;
  try {
    await sendPush(added, { title: `${user.name} shared a note with you`, body: note.title, url: `/notes/?id=${note.id}` }, { exclude: user.name, kind: 'other' });
  } catch (e) {
    console.error('Share notification failed:', e.message);
  }
}

export default async (req) => {
  const user = getUser(req);
  if (!user) return json(401, { error: 'Please sign in again.' });
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const vid = url.searchParams.get('versions') || url.searchParams.get('version') || url.searchParams.get('comments');
    if (vid) {
      if (!ID_PATTERN.test(vid)) return json(400, { error: 'Invalid note.' });
      const found = await readNote(vid);
      if (!found || !canView(user, found.note)) return json(404, { error: 'Note not found.' });
      if (url.searchParams.get('versions')) return json(200, { versions: await listVersions(vid) });
      if (url.searchParams.get('comments')) return json(200, { comments: await listComments(vid) });
      const v = await getVersion(vid, url.searchParams.get('key') || '');
      return v ? json(200, { version: v }) : json(404, { error: 'That version is gone.' });
    }
    const bl = url.searchParams.get('backlinks');
    if (bl) {
      if (!ID_PATTERN.test(bl)) return json(400, { error: 'Invalid note.' });
      const found = await readNote(bl);
      if (!found || !canView(user, found.note)) return json(404, { error: 'Note not found.' });
      const needle = `[[${String(found.note.title || '').trim().toLowerCase()}]]`;
      const notes = needle.length > 4 ? (await listVisible(user)).filter((n) => n.id !== bl && String(n.markdown || '').toLowerCase().includes(needle)) : [];
      return json(200, { notes: notes.slice(0, 20).map((n) => ({ id: n.id, title: n.title })) });
    }
    if (url.searchParams.get('mytasks')) {
      return json(200, { zone: familyTimeZone(), items: await tasksFor(user) });
    }
    if (url.searchParams.get('upcoming')) {
      return json(200, { zone: familyTimeZone(), now: Date.now(), items: await upcomingFor(user) });
    }
    const id = url.searchParams.get('id');
    if (id) {
      if (!ID_PATTERN.test(id)) return json(400, { error: 'Invalid note.' });
      const found = await readNote(id);
      if (!found || !canView(user, found.note)) return json(404, { error: 'Note not found.' });
      return json(200, found);
    }
    const notes = await listVisible(user);
    const pinned = await pinnedNoteIds(user).catch(() => []);
    return json(200, { notes: notes.map(summary), zone: familyTimeZone(), pinned });
  }

  if (req.method === 'DELETE') {
    const id = url.searchParams.get('id') || '';
    if (!ID_PATTERN.test(id)) return json(400, { error: 'Invalid note.' });
    const found = await readNote(id);
    if (!found || !canView(user, found.note)) return json(404, { error: 'Note not found.' });
    if (!canDelete(user, found.note)) return json(403, { error: 'Only the owner or a host can delete this note.' });
    await store().delete(`note/${id}`);
    await dropNoteReminders(id);
    await dropExtras(id);
    return json(200, { ok: true });
  }

  let body;
  try {
    body = await req.json();
  } catch (e) {
    return json(400, { error: 'Invalid request.' });
  }
  if (typeof body.markdown === 'string' && body.markdown.length > MAX_MARKDOWN) {
    return json(413, { error: 'This note is too long to save.' });
  }

  if (req.method === 'POST' && body.action === 'comment') {
    const found = ID_PATTERN.test(String(body.id || '')) ? await readNote(String(body.id)) : null;
    if (!found || !canView(user, found.note)) return json(404, { error: 'Note not found.' });
    try { return json(200, { comments: await addComment(user, found.note, body) }); } catch (e) { return json(e.status || 500, { error: e.message }); }
  }

  if (req.method === 'POST') {
    const created = await createNote(user, body);
    await announceShare(user, [], created.note);
    await syncReminders(created.note);
    await keepVersion(created.note, user, 'create');
    return json(200, created);
  }

  if (req.method === 'PUT') {
    const id = String(body.id || '');
    if (!ID_PATTERN.test(id)) return json(400, { error: 'Invalid note.' });
    const found = await readNote(id);
    if (!found || !canView(user, found.note)) return json(404, { error: 'Note not found.' });
    if (body.action === 'comment-resolve' || body.action === 'comment-delete') {
      try {
        return json(200, { comments: await changeComment(user, found.note, { commentId: String(body.commentId || ''), resolved: !!body.resolved, remove: body.action === 'comment-delete' }, mayManage(user, found.note)) });
      } catch (e) { return json(e.status || 500, { error: e.message }); }
    }
    if (body.action === 'toggle') {
      const result = await toggleTask(user, id, { index: Number(body.index), checked: !!body.checked, text: body.text });
      if (result.error) return json(result.status, result);
      if (result.note) { await syncReminders(result.note); await keepVersion(result.note, user, 'tick'); }
      return json(200, result);
    }
    if (!canEdit(user, found.note)) return json(403, { error: found.note.lockEdit ? 'Editing is locked on this note.' : 'You can\'t edit this note.' });
    if (body.etag && body.etag !== found.etag) {
      return json(409, { error: 'Someone else changed this note. Reload to see their changes.', note: found.note, etag: found.etag });
    }
    const result = await writeNote(user, found, body);
    if (result.error) return json(result.status || 403, { error: result.error });
    if (!result.conflict) await announceShare(user, found.note.sharedWith, result.note);
    if (result.conflict) return json(409, { error: 'Someone else changed this note. Reload to see their changes.' });
    await syncReminders(result.note);
    await keepVersion(result.note, user, body.approve !== undefined ? 'approve' : String(body.via || 'edit'));
    return json(200, result);
  }

  return json(405, { error: 'Method not allowed' });
};
