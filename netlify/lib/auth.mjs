// Who is calling: the X-Chowaniec-Key header, or the remembered-sign-in cookie
// (needed for <img> requests and the service worker, which can't add headers).
import passwords from '../../passwords.js';
import { userForKeyAsync } from './credentials.mjs';

export const { PASSCODE_HASHES } = passwords;

export function userForKey(key) {
  return key && Object.prototype.hasOwnProperty.call(PASSCODE_HASHES, key) ? { key, ...PASSCODE_HASHES[key] } : null;
}

// Vacation accounts (`limited: true` in passwords.js) may only use these functions: the chat and
// direct messages, calls (and joining them on /meet), notifications, their own settings, and the chat's
// live location and sign-up sheets (both only ever show the chat they were shared in).
// Every other function treats them as signed out.
export const LIMITED_FUNCTIONS = ['group', 'call', 'push', 'unread', 'settings', 'meeting-token', 'location', 'signup', 'account', 'auth'];

export function functionName(url) {
  try {
    const path = new URL(url, 'http://x').pathname;
    const m = /\/\.netlify\/functions\/([\w-]+)/.exec(path);
    return m ? m[1] : '';
  } catch (e) {
    return '';
  }
}

export const allowedFor = (user, fn) => !!user && (!user.limited || LIMITED_FUNCTIONS.includes(fn));

// Who is calling (async: a key can be a sign-in session, see ./credentials.mjs). Null when signed out,
// or when a trip account calls a function it isn't allowed to use.
export async function getUser(req) {
  const header = req.headers.get('x-chowaniec-key');
  let key = header;
  if (!key) {
    const cookie = req.headers.get('cookie') || '';
    const match = cookie.match(/(?:^|;\s*)chowaniec_auth=([0-9a-f]{64})(?:;|$)/);
    key = match ? match[1] : null;
  }
  const user = await userForKeyAsync(key);
  if (user) await refreshHidden();
  return user && allowedFor(user, functionName(req.url)) ? user : null;
}

// Like getUser, but a trip account Gabriel has switched off comes back as { paused: true }.
// Functions answer that with pausedReply(), which the app shows as "your account is switched off for now"
// instead of signing the person out.
export async function getActiveUser(req) {
  const user = await getUser(req);
  if (!user || !user.limited) return user;
  const { isPaused } = await import('./accounts.mjs');
  return (await isPaused(user.name)) ? { paused: true, name: user.name } : user;
}
export const pausedReply = () => Response.json({ error: 'Your account is switched off for now.', paused: true }, { status: 403 });

const accounts = () => Object.values(PASSCODE_HASHES).filter((u) => u.name !== 'Guest');

// The family (everyone but Guest and the vacation accounts).
export function familyNames() {
  return [...new Set(accounts().filter((u) => !u.limited).map((u) => u.name))];
}

// Trip accounts Gabriel has switched off are hidden everywhere: chat members, @mentions,
// direct messages, notifications. The list is refreshed on every signed-in request.
// (accounts.mjs caches the switches for a few seconds and updates that copy at once when Gabriel flips one.)
let HIDDEN = new Set();
export async function refreshHidden() {
  try {
    const { pausedNames } = await import('./accounts.mjs');
    HIDDEN = new Set(await pausedNames());
  } catch (e) { /* keep the last list */ }
  return HIDDEN;
}
export const isHiddenName = (name) => HIDDEN.has(name);

// The family plus the vacation accounts that are switched on.
export function allNames() {
  return [...new Set(accounts().map((u) => u.name))].filter((n) => !HIDDEN.has(n));
}

export const isLimitedName = (name) => accounts().some((u) => u.name === name && u.limited);

// Nicknames the family uses. A nickname works anywhere a name does: @mentions, asking the AI, and so on.
export const ALIASES = {
  Victoria: ['Vicky'],
  Nicole: [],
  Gabriel: ['Gabe'],
  Liliana: ['Lily'],
  Amelia: ['Mimi'],
  Emilia: ['Emilka', 'Pawlik']
};

// "vicky" -> "Victoria", "Gabe" -> "Gabriel", "nicole" -> "Nicole"; anything else -> null.
export function resolveName(word) {
  const w = String(word || '').trim().toLowerCase();
  if (!w) return null;
  for (const name of allNames()) {
    if (name.toLowerCase() === w) return name;
    if ((ALIASES[name] || []).some((a) => a.toLowerCase() === w)) return name;
  }
  return null;
}

// The family heads who may send an @important ping.
export const canPingImportant = (user) => !!user && !!user.host && user.name !== 'Guest';
export const isHostName = (name) => Object.values(PASSCODE_HASHES).some((u) => u.name === name && u.host && u.name !== 'Guest');

export function json(status, body) {
  return Response.json(body, { status });
}
