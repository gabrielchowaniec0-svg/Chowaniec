// Feedback from the "Idea or problem?" button (store "feedback").
//   item/<time>-<id>  { id, type, message, page, title, user, device, viewport, theme, at, img }
//   img/<imgId>       { mime, data (base64) }  served without sign-in by an unguessable id
//   meta/inbox        { noteId }  the "Feedback inbox" note (owned by Gabriel) that gets one checklist line per item
import { getStore } from '@netlify/blobs';
import { randomBytes } from 'node:crypto';
import { familyNames } from './auth.mjs';
import { createNote, readNote, store as notesStore } from './notes-store.mjs';
import { sendPush } from './push.mjs';

const store = () => getStore({ name: 'feedback', consistency: 'strong' });
export const TYPES = { idea: 'Idea', problem: 'Problem', love: 'Love it' };
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const IMG_ID = /^[A-Za-z0-9_-]{24,64}$/;

const oneLine = (s, n) => String(s || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const inboxOwner = () => (familyNames().includes('Gabriel') ? 'Gabriel' : familyNames()[0]);

async function inboxNote() {
  const meta = await store().get('meta/inbox', { type: 'json' });
  if (meta && meta.noteId) {
    const found = await readNote(meta.noteId);
    if (found) return found.note.id;
  }
  const owner = inboxOwner();
  const { note } = await createNote({ name: owner }, {
    title: 'Feedback inbox',
    markdown: '# Feedback inbox\n\nIdeas, problems and things people love, sent from the "Idea or problem?" button. Tick each one off when it\'s handled.\n\n'
  });
  await store().setJSON('meta/inbox', { noteId: note.id });
  return note.id;
}

async function appendLine(noteId, line) {
  for (let i = 0; i < 6; i++) {
    const found = await readNote(noteId);
    if (!found) return false;
    const md = String(found.note.markdown || '').replace(/\s*$/, '\n');
    const note = { ...found.note, markdown: md + line + '\n', updatedAt: new Date().toISOString(), updatedBy: found.note.owner };
    const res = await notesStore().setJSON(`note/${noteId}`, note, { onlyIfMatch: found.etag });
    if (res.modified) return true;
  }
  return false;
}

export async function saveFeedback(user, input, origin) {
  const type = TYPES[input.type] ? input.type : 'idea';
  const message = String(input.message || '').trim().slice(0, 4000);
  if (!message && !input.screenshot) throw Object.assign(new Error('Write a few words first.'), { status: 400 });
  const id = randomBytes(9).toString('hex');
  const at = new Date().toISOString();
  let img = null;
  const shot = typeof input.screenshot === 'string' ? input.screenshot.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/) : null;
  if (shot && shot[2].length * 0.75 <= MAX_IMAGE_BYTES) {
    img = randomBytes(18).toString('base64url');          // 24 characters, unguessable
    await store().setJSON(`img/${img}`, { mime: shot[1], data: shot[2] });
  }
  const page = oneLine(input.page, 300) || '/';
  const item = {
    id, type, message, page, title: oneLine(input.title, 200), user: user.name, at, img,
    device: oneLine(input.device, 200), viewport: oneLine(input.viewport, 40), theme: oneLine(input.theme, 40)
  };
  await store().setJSON(`item/${at.replace(/[:.]/g, '-')}-${id}`, item);

  const owner = inboxOwner();
  const imgUrl = img ? `${origin}/.netlify/functions/feedback?img=${img}` : '';
  const path = page.split('?')[0];
  const text = oneLine(message, 300).replace(/\[/g, '(').replace(/\]/g, ')') || '(screenshot only)';
  const line = `- [ ] @${owner} [${TYPES[type]}] ${user.name} on ${path}: ${text}${imgUrl ? ` ([screenshot](${imgUrl}))` : ''}`;
  let noteId = null;
  try { noteId = await inboxNote(); await appendLine(noteId, line); } catch (e) { console.error('Feedback inbox failed:', e.message); }
  if (user.name !== owner) {
    try {
      await sendPush([owner], { title: `${TYPES[type]} from ${user.name}`, body: oneLine(message, 160) || 'Sent a screenshot', url: noteId ? `/notes/?id=${noteId}` : '/notes/', tag: `feedback-${id}` }, { kind: 'other' });
    } catch (e) { console.error('Feedback push failed:', e.message); }
  }
  return { id, img: !!img, noteId };
}

export async function readImage(imgId) {
  if (!IMG_ID.test(imgId || '')) return null;
  return store().get(`img/${imgId}`, { type: 'json' });
}
