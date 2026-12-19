// The app on each phone checks in here (see /account-sync.js).
//   GET ?public=1                     -> { paused: [names] }   no sign-in needed: the sign-in page hides switched-off accounts
//   POST { action: 'checkin', device, signedInAt }
//        -> { paused, signOut, prompts, remote }   saves how this device is set up, returns what Gabriel asked for
//        (also `commands`: Gabriel's "fix my app" and "open this screen", and `hidden`: switched-off trip accounts)
//   POST { action: 'prompt', id, status: 'done'|'dismissed' }  -> { ok }
//   POST { action: 'command', id, report }                     -> { ok }   the app ran one of Gabriel's commands
//   POST { action: 'receipt', id, device }                     -> { ok }   a test notification reached this phone (from sw.js)
//   GET  ?trip=1                                               -> { info, days, tz }  the trip info card (and each day's plan), for people in the trip chat
import { tripCard } from '../lib/trip.mjs';
import { getUser, json } from '../lib/auth.mjs';
import {
  pausedNames, isPaused, signOutAt, cleanDevice, saveDevice, getPrompts, updatePrompt, getRemote,
  pendingCommands, finishCommand, pushTestReceived, getTripInfo, setRemoteLanguage
} from '../lib/accounts.mjs';
import { canAccessRoom, VACATION_ROOM } from '../lib/rooms.mjs';

export default async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET' && url.searchParams.get('public')) {
    return json(200, { paused: await pausedNames() });
  }
  // A switched-off account may still check in: that's how its app learns it is switched off.
  const user = await getUser(req);
  if (!user || user.name === 'Guest') return json(401, { error: 'Please sign in again.' });
  if (req.method === 'GET' && url.searchParams.get('trip')) {
    if (!canAccessRoom(user.name, VACATION_ROOM)) return json(403, { error: 'You’re not in the trip chat.' });
    return json(200, await tripCard());
  }
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  let body;
  try { body = await req.json(); } catch (e) { return json(400, { error: 'Invalid request.' }); }
  if (!body || typeof body !== 'object') return json(400, { error: 'Invalid request.' });

  if (body.action === 'checkin') {
    const paused = user.limited ? await isPaused(user.name) : false;
    const cutoff = await signOutAt(user.name);
    const signedInAt = Number(body.signedInAt) || 0;
    if (cutoff && signedInAt < cutoff) return json(200, { signOut: true });
    const device = cleanDevice(body.device);
    if (device) await saveDevice(user.name, device);
    if (paused) return json(200, { paused: true });
    const [prompts, remote, commands] = await Promise.all([getPrompts(user.name), getRemote(user.name), pendingCommands(user.name)]);
    // `hidden`: switched-off trip accounts, which the app leaves out of every list of people.
    return json(200, { paused: false, prompts: prompts.filter((p) => p.status === 'pending'), remote, commands, hidden: await pausedNames() });
  }

  if (body.action === 'command') {
    if (typeof body.id !== 'string') return json(400, { error: 'Invalid request.' });
    await finishCommand(user.name, body.id, body.report);
    return json(200, { ok: true });
  }
  if (body.action === 'language') {
    if (!['en', 'pl'].includes(body.lang)) return json(400, { error: 'Unknown language.' });
    const r = await setRemoteLanguage(user.name, body.lang);
    return json(200, { ok: true, v: r.language.v });
  }
  if (body.action === 'receipt') {
    if (typeof body.id !== 'string') return json(400, { error: 'Invalid request.' });
    await pushTestReceived(user.name, body.id, body.device);
    return json(200, { ok: true });
  }

  if (body.action === 'prompt') {
    if (typeof body.id !== 'string' || !['done', 'dismissed'].includes(body.status)) return json(400, { error: 'Invalid request.' });
    await updatePrompt(user.name, body.id, body.status);
    return json(200, { ok: true });
  }
  return json(400, { error: 'Unknown action.' });
};
