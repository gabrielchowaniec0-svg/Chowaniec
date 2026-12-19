// Passcodes people choose themselves, sign-in sessions, and Face ID / fingerprint (passkeys).
//
// How sign-in works:
//   - Everyone starts with the passcode in passwords.js. Its SHA-256 hash is their sign-in key (the old way).
//   - Once someone picks their own passcode (or Gabriel sets one), that old key stops working everywhere, and
//     each sign-in gets its own random session key instead. Sessions are stored here and can be ended.
//   - Face ID / fingerprint sign-ins (WebAuthn passkeys) also get a session key.
// Stored in Netlify Blobs, store "auth":
//   state                 { passcodes: { name: { salt, hash, changedAt, by } }, offered: { name: ts } }
//   sessions/<key>        { name, createdAt, via, device }
//   by-name/<name>        [keys]           so all of someone's sessions can be ended
//   passkeys/<name>       [{ id, publicKey, counter, transports, createdAt, device }]
//   challenge/<id>        { challenge, name, kind, at }
//   fails/<name>          { count, until }  a few wrong passcodes in a row pause sign-in for that name
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import passwords from '../../passwords.js';

const { PASSCODE_HASHES } = passwords;
const store = () => getStore({ name: 'auth', consistency: 'strong' });
const enc = (s) => encodeURIComponent(s);
const SESSION_DAYS = 180;

// ---------- state (cached briefly per server instance) ----------
let stateCache = null;
let stateAt = 0;
export async function getState(fresh) {
  if (!fresh && stateCache && Date.now() - stateAt < 4000) return stateCache;
  const doc = (await store().get('state', { type: 'json' })) || {};
  stateCache = { passcodes: doc.passcodes || {}, offered: doc.offered || {} };
  stateAt = Date.now();
  return stateCache;
}
async function saveState(state) {
  await store().setJSON('state', state);
  stateCache = state;
  stateAt = Date.now();
}

export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const staticEntry = (key) => (Object.prototype.hasOwnProperty.call(PASSCODE_HASHES, key) ? PASSCODE_HASHES[key] : null);
export const accountInfo = (name) => {
  const e = Object.values(PASSCODE_HASHES).find((u) => u.name === name);
  return e ? { name: e.name, host: !!e.host, limited: !!e.limited } : null;
};
export const hasCustomPasscode = (state, name) => !!state.passcodes[name];

// ---------- who a key belongs to ----------
const sessionCache = new Map();   // key -> { value, at }
export async function userForKeyAsync(key) {
  if (!key || !/^[0-9a-f]{64}$/.test(key)) return null;
  const st = staticEntry(key);
  if (st) {
    // The original passcode's key stops working once that person has their own passcode.
    const state = await getState();
    return hasCustomPasscode(state, st.name) ? null : { key, ...st };
  }
  const hit = sessionCache.get(key);
  let session;
  if (hit && Date.now() - hit.at < 30000) session = hit.value;
  else {
    session = await store().get(`sessions/${key}`, { type: 'json' });
    sessionCache.set(key, { value: session, at: Date.now() });
  }
  if (!session || Date.now() - session.createdAt > SESSION_DAYS * 86400000) return null;
  const info = accountInfo(session.name);
  return info ? { key, ...info } : null;
}

// ---------- passcodes ----------
function hashPasscode(passcode, salt) {
  return crypto.scryptSync(String(passcode), Buffer.from(salt, 'hex'), 32, { N: 16384, r: 8, p: 1 }).toString('hex');
}
function matchesCustom(entry, passcode) {
  const a = Buffer.from(hashPasscode(passcode, entry.salt), 'hex');
  const b = Buffer.from(entry.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// Phones like to add a capital letter or a space: try exactly what was typed, then a tidied-up version.
const variants = (p) => [...new Set([String(p), String(p).trim(), String(p).trim().toLowerCase()])].filter(Boolean);

// Which account a passcode opens. `name` narrows it to one person (the sign-in page always sends it).
// Returns { name, staticKey? } or null.
export async function checkPasscode(passcode, name) {
  const state = await getState(true);
  for (const p of variants(passcode)) {
    const h = sha256(p);
    const st = staticEntry(h);
    if (st && (!name || st.name === name) && !hasCustomPasscode(state, st.name)) return { name: st.name, staticKey: h };
    for (const [who, entry] of Object.entries(state.passcodes)) {
      if (name && who !== name) continue;
      if (matchesCustom(entry, p)) return { name: who };
    }
  }
  return null;
}

export const PASSCODE_RULE = 'Use at least 4 characters.';
export function validNewPasscode(p) {
  return typeof p === 'string' && p.trim().length >= 4 && p.length <= 64;
}
// A new passcode can't be one that already opens a different account.
export async function passcodeTaken(passcode, name) {
  const other = await checkPasscode(passcode);
  return !!other && other.name !== name;
}

export async function setPasscode(name, passcode, by) {
  const state = await getState(true);
  const salt = crypto.randomBytes(16).toString('hex');
  state.passcodes[name] = { salt, hash: hashPasscode(passcode.trim(), salt), changedAt: Date.now(), by };
  state.offered[name] = state.offered[name] || Date.now();
  await saveState(state);
}
export async function resetPasscode(name) {
  const state = await getState(true);
  delete state.passcodes[name];
  delete state.offered[name];   // they'll be offered a new passcode again next sign-in
  await saveState(state);
}
export async function markOffered(name) {
  const state = await getState(true);
  state.offered[name] = Date.now();
  await saveState(state);
}

// ---------- sessions ----------
export async function createSession(name, via, device) {
  const key = crypto.randomBytes(32).toString('hex');
  await store().setJSON(`sessions/${key}`, { name, createdAt: Date.now(), via, device: String(device || '').slice(0, 120) });
  const list = (await store().get(`by-name/${enc(name)}`, { type: 'json' })) || [];
  list.push(key);
  await store().setJSON(`by-name/${enc(name)}`, list.slice(-40));
  return key;
}
export async function listSessions(name) {
  const list = (await store().get(`by-name/${enc(name)}`, { type: 'json' })) || [];
  const all = await Promise.all(list.map(async (key) => ({ key, s: await store().get(`sessions/${key}`, { type: 'json' }) })));
  return all.filter((x) => x.s && Date.now() - x.s.createdAt < SESSION_DAYS * 86400000);
}
// Ends all of someone's sessions (except `keep`).
export async function endSessions(name, keep) {
  const list = (await store().get(`by-name/${enc(name)}`, { type: 'json' })) || [];
  await Promise.all(list.filter((k) => k !== keep).map((k) => { sessionCache.delete(k); return store().delete(`sessions/${k}`); }));
  await store().setJSON(`by-name/${enc(name)}`, keep && list.includes(keep) ? [keep] : []);
}
export async function endSession(key) {
  const s = await store().get(`sessions/${key}`, { type: 'json' });
  sessionCache.delete(key);
  await store().delete(`sessions/${key}`);
  if (s) {
    const list = (await store().get(`by-name/${enc(s.name)}`, { type: 'json' })) || [];
    await store().setJSON(`by-name/${enc(s.name)}`, list.filter((k) => k !== key));
  }
}

// ---------- too many wrong passcodes ----------
export async function lockedFor(name) {
  const f = (await store().get(`fails/${enc(name || '_any')}`, { type: 'json' })) || {};
  return f.until && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 60000) : 0;
}
export async function noteFailure(name) {
  const k = `fails/${enc(name || '_any')}`;
  const f = (await store().get(k, { type: 'json' })) || { count: 0 };
  f.count = (f.count || 0) + 1;
  if (f.count >= 8) { f.until = Date.now() + 10 * 60000; f.count = 0; }
  await store().setJSON(k, f);
}
export async function clearFailures(name) {
  await store().delete(`fails/${enc(name || '_any')}`);
}

// ---------- passkeys (Face ID / fingerprint) ----------
export async function getPasskeys(name) {
  return (await store().get(`passkeys/${enc(name)}`, { type: 'json' })) || [];
}
export async function savePasskeys(name, list) {
  await store().setJSON(`passkeys/${enc(name)}`, list.slice(-10));
}
export async function saveChallenge(data) {
  const id = crypto.randomBytes(12).toString('hex');
  await store().setJSON(`challenge/${id}`, { ...data, at: Date.now() });
  return id;
}
export async function takeChallenge(id) {
  if (typeof id !== 'string' || !/^[0-9a-f]{24}$/.test(id)) return null;
  const c = await store().get(`challenge/${id}`, { type: 'json' });
  await store().delete(`challenge/${id}`);
  return c && Date.now() - c.at < 5 * 60000 ? c : null;
}
