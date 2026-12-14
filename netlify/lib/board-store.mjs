// Content board: the family's YouTube videos from idea to posted. Stored in Netlify Blobs (store "board", one
// record "main"), changed with etag checks and retries so two people dragging at once never lose a change.
//   { v, cards: [card], log: [{ at, who, text }] }
//   card: { id, title, channel, column, pos, people: [names], owner, due (YYYY-MM-DD|''), notes, noteId,
//           checklist: [{ text, done }], createdBy, createdAt, updatedAt, updatedBy }
import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { familyNames, resolveName } from './auth.mjs';

export const COLUMNS = ['idea', 'scripted', 'filmed', 'edited', 'posted'];
export const COLUMN_NAMES = { idea: 'Idea', scripted: 'Scripted', filmed: 'Filmed', edited: 'Edited', posted: 'Posted' };
export const CHANNELS = ['The Chowaniec Family', 'Not Lily & Emilia'];
const MAX_CARDS = 400;
const MAX_LOG = 60;
const NOTE_ID = /^[a-z0-9]{12,40}$/;

const store = () => getStore({ name: 'board', consistency: 'strong' });
const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const clean = (t, n) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n);
const now = () => new Date().toISOString();

function cleanPeople(list) {
  const names = familyNames();
  return [...new Set((Array.isArray(list) ? list : []).map((n) => resolveName(n) || (names.includes(n) ? n : null)).filter(Boolean))].slice(0, 12);
}

// Fields a person may set on a card (anything missing keeps `base`'s value).
export function cleanCard(input, base = {}) {
  const has = (k) => input && Object.prototype.hasOwnProperty.call(input, k);
  const card = { ...base };
  if (has('title')) card.title = clean(input.title, 120);
  if (has('channel')) card.channel = CHANNELS.includes(input.channel) ? input.channel : CHANNELS[0];
  if (has('column')) card.column = COLUMNS.includes(input.column) ? input.column : 'idea';
  if (has('people')) card.people = cleanPeople(input.people);
  if (has('due')) card.due = /^\d{4}-\d{2}-\d{2}$/.test(String(input.due || '')) ? String(input.due) : '';
  if (has('notes')) card.notes = String(input.notes == null ? '' : input.notes).slice(0, 4000);
  if (has('noteId')) card.noteId = NOTE_ID.test(String(input.noteId || '')) ? String(input.noteId) : '';
  if (has('checklist')) {
    card.checklist = (Array.isArray(input.checklist) ? input.checklist : []).slice(0, 40)
      .map((c) => ({ text: clean(c && c.text, 160), done: !!(c && c.done) })).filter((c) => c.text);
  }
  return card;
}

async function load() {
  const entry = await store().getWithMetadata('main', { type: 'json' });
  if (entry && entry.data) return { B: entry.data, etag: entry.etag };
  return { B: { v: 0, cards: [], log: [] }, etag: null };
}

// Runs `fn(board)` and saves, retrying if someone else saved at the same moment.
async function mutate(fn) {
  for (let i = 0; i < 6; i++) {
    const { B, etag } = await load();
    const out = fn(B);
    B.v = (B.v || 0) + 1;
    B.log = (B.log || []).slice(0, MAX_LOG);
    const r = etag ? await store().setJSON('main', B, { onlyIfMatch: etag }) : await store().setJSON('main', B, { onlyIfNew: true });
    if (r.modified) return { board: B, out };
  }
  throw bad('The board was busy. Try again.', 409);
}

const log = (B, who, text) => B.log.unshift({ at: now(), who, text });
const inColumn = (B, col) => B.cards.filter((c) => c.column === col).sort((a, b) => a.pos - b.pos);
function renumber(B, col) { inColumn(B, col).forEach((c, i) => { c.pos = i; }); }
const mayDelete = (user, card) => !!user.host || card.createdBy === user.name || card.owner === user.name;

export async function getBoard() {
  const { B } = await load();
  return B;
}

export async function createCard(user, input) {
  const card = cleanCard({ channel: CHANNELS[0], column: 'idea', people: [], due: '', notes: '', noteId: '', checklist: [], ...input });
  if (!card.title) throw bad('Give the video a title.');
  return mutate((B) => {
    if (B.cards.length >= MAX_CARDS) throw bad('The board is full. Delete some posted videos first.');
    const t = now();
    Object.assign(card, { id: crypto.randomBytes(6).toString('hex'), owner: user.name, createdBy: user.name, createdAt: t, updatedAt: t, updatedBy: user.name });
    // New cards go to the top of their column.
    inColumn(B, card.column).forEach((c) => { c.pos += 1; });
    card.pos = 0;
    B.cards.push(card);
    log(B, user.name, `added “${card.title}” to ${COLUMN_NAMES[card.column]}`);
    return card;
  });
}

export async function updateCard(user, id, input) {
  return mutate((B) => {
    const card = B.cards.find((c) => c.id === id);
    if (!card) throw bad('That card is gone.', 404);
    const before = card.column;
    const next = cleanCard(input, card);
    if (!next.title) throw bad('Give the video a title.');
    Object.assign(card, next, { updatedAt: now(), updatedBy: user.name });
    if (card.column !== before) {
      inColumn(B, card.column).forEach((c) => { if (c !== card) c.pos += 1; });
      card.pos = 0;
      renumber(B, before);
      log(B, user.name, `moved “${card.title}” to ${COLUMN_NAMES[card.column]}`);
    } else log(B, user.name, `edited “${card.title}”`);
    return card;
  });
}

// Moves a card to `column` at index `pos` (0 = top).
export async function moveCard(user, id, column, pos) {
  if (!COLUMNS.includes(column)) throw bad('Unknown column.');
  return mutate((B) => {
    const card = B.cards.find((c) => c.id === id);
    if (!card) throw bad('That card is gone.', 404);
    const from = card.column;
    const others = inColumn(B, column).filter((c) => c !== card);
    const at = Math.max(0, Math.min(others.length, Number.isFinite(Number(pos)) ? Math.round(Number(pos)) : 0));
    others.splice(at, 0, card);
    card.column = column;
    others.forEach((c, i) => { c.pos = i; });
    if (from !== column) renumber(B, from);
    card.updatedAt = now();
    card.updatedBy = user.name;
    if (from !== column) log(B, user.name, `moved “${card.title}” to ${COLUMN_NAMES[column]}`);
    return card;
  });
}

export async function deleteCard(user, id) {
  return mutate((B) => {
    const card = B.cards.find((c) => c.id === id);
    if (!card) throw bad('That card is gone.', 404);
    if (!mayDelete(user, card)) throw bad('Only the person who added this card, or a host, can delete it.', 403);
    B.cards = B.cards.filter((c) => c !== card);
    renumber(B, card.column);
    log(B, user.name, `deleted “${card.title}”`);
    return { ok: true };
  });
}

// Applies AI proposals the person approved: [{ type:'move', id, column } | { type:'create', title, channel, column, people, due, notes }]
export async function applyProposals(user, proposals, noteId) {
  const done = [];
  for (const p of (Array.isArray(proposals) ? proposals : []).slice(0, 30)) {
    if (p && p.type === 'move' && typeof p.id === 'string' && COLUMNS.includes(p.column)) {
      try { await moveCard(user, p.id, p.column, 0); done.push(p); } catch (e) { /* card gone: skip */ }
    } else if (p && p.type === 'create' && clean(p.title, 120)) {
      await createCard(user, { title: p.title, channel: p.channel, column: COLUMNS.includes(p.column) ? p.column : 'idea', people: p.people, due: p.due, notes: p.notes, noteId: noteId || '' });
      done.push(p);
    }
  }
  return done;
}

// Cards with a target date between `from` and `to` (YYYY-MM-DD, inclusive), for the Calendar.
export async function cardsDueBetween(from, to) {
  const B = await getBoard();
  return (B.cards || []).filter((c) => c.due && c.due >= from && c.due <= to)
    .map((c) => ({ id: c.id, title: c.title, due: c.due, column: c.column, columnName: COLUMN_NAMES[c.column], channel: c.channel, people: c.people || [] }));
}

// The board grouped by column (for Bob): { idea: [...], scripted: [...], ... }.
export async function boardByColumn() {
  const B = await getBoard();
  const out = {};
  COLUMNS.forEach((col) => {
    out[col] = (B.cards || []).filter((c) => c.column === col).sort((a, b) => a.pos - b.pos)
      .map((c) => ({ id: c.id, title: c.title, channel: c.channel, people: c.people || [], due: c.due || '', checklist: `${(c.checklist || []).filter((x) => x.done).length}/${(c.checklist || []).length}` }));
  });
  return out;
}
