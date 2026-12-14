// Version history and comments for notes.
//
// Versions (store "note-versions"): every save keeps a copy of the note. Saves by the same person (and the same kind:
// typing, AI, restore) within 10 minutes share one version, so autosave doesn't flood the list. An index per note
// (i/<id>) lists them; the copies are at v/<id>/<ms>. At most MAX_VERSIONS are kept per note.
// Comments (store "note-comments", key c/<id>): [{ id, by, at, text, anchor, resolved, resolvedBy }].
import { getStore } from '@netlify/blobs';
import { randomUUID } from 'node:crypto';
import { resolveName } from './auth.mjs';
import { canView } from './notes-store.mjs';
import { sendPush } from './push.mjs';

const versions = () => getStore({ name: 'note-versions', consistency: 'strong' });
const comments = () => getStore({ name: 'note-comments', consistency: 'strong' });
const MAX_VERSIONS = 80;
const MERGE_MS = 10 * 60 * 1000;
const VIA = ['edit', 'ai', 'restore', 'tick', 'create', 'approve'];

async function update(storeFn, key, fn, fresh) {
  for (let i = 0; i < 6; i++) {
    const entry = await storeFn().getWithMetadata(key, { type: 'json' });
    const data = entry && entry.data ? entry.data : fresh();
    const out = fn(data);
    if (out === null) return data;
    const r = entry ? await storeFn().setJSON(key, out, { onlyIfMatch: entry.etag }) : await storeFn().setJSON(key, out, { onlyIfNew: true });
    if (r.modified) return out;
  }
  throw Object.assign(new Error('Busy, try again.'), { status: 409 });
}

export async function recordVersion(note, by, via = 'edit', now = Date.now()) {
  const kind = VIA.includes(via) ? via : 'edit';
  let dropKeys = [];
  let key = null;
  await update(versions, `i/${note.id}`, (index) => {
    const list = Array.isArray(index.list) ? index.list.slice() : [];
    const last = list[0];
    if (last && last.by === by && last.via === kind && now - last.at < MERGE_MS && kind !== 'restore' && kind !== 'approve') {
      key = last.key;
      list[0] = { ...last, at: now, title: note.title, chars: String(note.markdown || '').length };
    } else {
      key = `v/${note.id}/${now}`;
      list.unshift({ key, at: now, by, via: kind, title: note.title, chars: String(note.markdown || '').length });
    }
    dropKeys = list.slice(MAX_VERSIONS).map((v) => v.key);
    return { list: list.slice(0, MAX_VERSIONS) };
  }, () => ({ list: [] }));
  await versions().setJSON(key, { title: note.title, markdown: note.markdown, by, at: now, via: kind });
  for (const k of dropKeys) { try { await versions().delete(k); } catch (e) { /* already gone */ } }
}

export async function listVersions(id) {
  const index = await versions().get(`i/${id}`, { type: 'json' });
  return (index && index.list) || [];
}

export async function getVersion(id, key) {
  if (!String(key).startsWith(`v/${id}/`)) return null;
  return versions().get(key, { type: 'json' });
}

export async function dropExtras(id) {
  try {
    for (const v of await listVersions(id)) await versions().delete(v.key);
    await versions().delete(`i/${id}`);
    await comments().delete(`c/${id}`);
  } catch (e) { /* best effort */ }
}

// ---------- Comments ----------
export async function listComments(id) {
  const data = await comments().get(`c/${id}`, { type: 'json' });
  return (data && data.items) || [];
}

export async function addComment(user, note, { text, anchor }) {
  const body = String(text || '').replace(/\s+$/, '').slice(0, 2000);
  if (!body.trim()) throw Object.assign(new Error('Write a comment first.'), { status: 400 });
  const item = { id: randomUUID().slice(0, 12), by: user.name, at: new Date().toISOString(), text: body, anchor: String(anchor || '').slice(0, 500), resolved: false };
  const data = await update(comments, `c/${note.id}`, (d) => ({ items: [...(d.items || []), item].slice(-300) }), () => ({ items: [] }));
  // Tell the note's owner and anyone @mentioned in the comment.
  const tagged = [...body.matchAll(/@([\p{L}][\p{L}\p{N}_-]*)/gu)].map((m) => resolveName(m[1])).filter(Boolean);
  const people = [...new Set([note.owner, ...tagged])].filter((n) => n !== user.name && canView({ name: n }, note));
  if (people.length) {
    try {
      await sendPush(people, { title: `${user.name} commented on “${note.title}”`.slice(0, 110), body: body.slice(0, 180), url: `/notes/?id=${note.id}&comments=1`, tag: `note-c-${note.id}` }, { kind: 'other' });
    } catch (e) { console.error('Comment push failed:', e.message); }
  }
  return data.items;
}

export async function changeComment(user, note, { commentId, resolved, remove }, mayManage) {
  const data = await update(comments, `c/${note.id}`, (d) => {
    const items = (d.items || []).slice();
    const i = items.findIndex((c) => c.id === commentId);
    if (i < 0) throw Object.assign(new Error('That comment is gone.'), { status: 404 });
    if (remove) {
      if (items[i].by !== user.name && !mayManage) throw Object.assign(new Error('Only the person who wrote it, the owner or a host can delete a comment.'), { status: 403 });
      items.splice(i, 1);
    } else {
      items[i] = { ...items[i], resolved: !!resolved, resolvedBy: resolved ? user.name : undefined };
    }
    return { items };
  }, () => ({ items: [] }));
  return data.items;
}
