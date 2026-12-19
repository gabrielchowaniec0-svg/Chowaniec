// The app on each phone checks in here (see /account-sync.js).
//   GET ?public=1                     -> { paused: [names] }   no sign-in needed: the sign-in page hides switched-off accounts
//   POST { action: 'checkin', device, signedInAt }
//        -> { paused, signOut, prompts, remote }   saves how this device is set up, returns what Gabriel asked for
//   POST { action: 'prompt', id, status: 'done'|'dismissed' }  -> { ok }
import { getUser, json } from '../lib/auth.mjs';
import { pausedNames, isPaused, signOutAt, cleanDevice, saveDevice, getPrompts, updatePrompt, getRemote } from '../lib/accounts.mjs';

export default async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET' && url.searchParams.get('public')) {
    return json(200, { paused: await pausedNames() });
  }
  // A switched-off account may still check in: that's how its app learns it is switched off.
  const user = await getUser(req);
  if (!user || user.name === 'Guest') return json(401, { error: 'Please sign in again.' });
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
    const [prompts, remote] = await Promise.all([getPrompts(user.name), getRemote(user.name)]);
    // `hidden`: switched-off trip accounts, which the app leaves out of every list of people.
    return json(200, { paused: false, prompts: prompts.filter((p) => p.status === 'pending'), remote, hidden: await pausedNames() });
  }

  if (body.action === 'prompt') {
    if (typeof body.id !== 'string' || !['done', 'dismissed'].includes(body.status)) return json(400, { error: 'Invalid request.' });
    await updatePrompt(user.name, body.id, body.status);
    return json(200, { ok: true });
  }
  return json(400, { error: 'Unknown action.' });
};
