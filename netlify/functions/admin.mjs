// Gabriel's account controls (/admin/). Only Gabriel can use this.
//   GET  -> { people: [{ name, host, limited, enabled, devices, prompts, settings, remote }], pushReady }
//   POST { action: 'enable', names: [...], enabled }                  switch trip accounts on or off
//   POST { action: 'prompt', names: [...], type, text?, size?, push? } ask people to do something
//   POST { action: 'cancel-prompt', name, id }
//   POST { action: 'text-size', name, size }                          change their text size on every device
//   POST { action: 'notifications', name, messages }                  'all' | 'mentions' | 'off'
//   POST { action: 'quiet-hours', name, quietHours: { on, start, end } }
//   POST { action: 'sign-out', name }                                 sign them out on every device
//   POST { action: 'forget-device', name, id }
//   POST { action: 'set-passcode', name, passcode }                   give them a new passcode (signs them out everywhere)
//   POST { action: 'reset-passcode', name }                           back to their original passcode
//   POST { action: 'remove-passkeys', name }                          turn off Face ID / fingerprint on all their phones
import { getUser, json } from '../lib/auth.mjs';
import {
  isAdmin, accountList, accountByName, getControl, isEnabledIn, setEnabled, signOutEverywhere,
  getDevices, forgetDevice, getPrompts, addPrompt, updatePrompt, getRemote, setRemoteTextSize, PROMPT_TYPES, TEXT_SIZES
} from '../lib/accounts.mjs';
import { getSettings, saveSettings } from '../lib/user-settings.mjs';
import { pushConfig, sendPush } from '../lib/push.mjs';
import { getState, setPasscode, resetPasscode, validNewPasscode, passcodeTaken, PASSCODE_RULE, endSessions, listSessions, getPasskeys, savePasskeys } from '../lib/credentials.mjs';

const PROMPT_PUSH = {
  install: { title: 'Gabriel: install the app', body: 'Open Chowaniec and follow the steps to add it to your home screen.' },
  notifications: { title: 'Gabriel: turn on notifications', body: 'Open Chowaniec and tap "Turn on notifications".' },
  textsize: { title: 'Gabriel: text size', body: 'Open Chowaniec to choose your text size.' },
  message: { title: 'Message from Gabriel', body: '' }
};

async function person(acc, control) {
  const [devices, prompts, settings, remote, auth, passkeys, sessions] = await Promise.all([getDevices(acc.name), getPrompts(acc.name), getSettings(acc.name), getRemote(acc.name), getState(), getPasskeys(acc.name), listSessions(acc.name)]);
  const pc = auth.passcodes[acc.name];
  return {
    ...acc,
    enabled: isEnabledIn(control, acc.name),
    signOutAt: (control.accounts[acc.name] && control.accounts[acc.name].signOutAt) || 0,
    devices: Object.values(devices).sort((a, b) => b.lastSeen - a.lastSeen),
    prompts: prompts.slice(-10).reverse(),
    settings: { notifications: settings.notifications },
    remote,
    passcode: pc ? { custom: true, changedAt: pc.changedAt, by: pc.by } : { custom: false },
    firstSignIn: !!auth.offered[acc.name],
    passkeys: passkeys.map((k) => ({ device: k.device, createdAt: k.createdAt, lastUsed: k.lastUsed || 0 })),
    sessions: sessions.length
  };
}

export default async (req) => {
  const user = await getUser(req);
  if (!user) return json(401, { error: 'Please sign in again.' });
  if (!isAdmin(user)) return json(403, { error: 'Only Gabriel can manage accounts.' });

  if (req.method === 'GET') {
    const control = await getControl(true);
    const people = await Promise.all(accountList().filter((a) => a.name !== user.name).map((a) => person(a, control)));
    return json(200, { people, pushReady: !!pushConfig(), now: Date.now() });
  }
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  let body;
  try { body = await req.json(); } catch (e) { return json(400, { error: 'Invalid request.' }); }
  if (!body || typeof body !== 'object') return json(400, { error: 'Invalid request.' });
  const names = (Array.isArray(body.names) ? body.names : [body.name]).filter((n) => typeof n === 'string' && accountByName(n) && n !== user.name);
  if (!names.length) return json(400, { error: 'Pick someone first.' });
  const name = names[0];

  switch (body.action) {
    case 'enable': {
      await setEnabled(names, !!body.enabled);
      return json(200, { ok: true });
    }
    case 'prompt': {
      if (!PROMPT_TYPES.includes(body.type)) return json(400, { error: 'Unknown prompt.' });
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (body.type === 'message' && !text) return json(400, { error: 'Write the message first.' });
      const size = TEXT_SIZES.includes(body.size) ? body.size : '';
      await Promise.all(names.map((n) => addPrompt(n, { type: body.type, text, size })));
      let pushed = 0;
      if (body.push && pushConfig()) {
        const p = PROMPT_PUSH[body.type];
        pushed = await sendPush(names, { title: p.title, body: body.type === 'message' ? text.slice(0, 180) : p.body, url: '/', tag: `admin-${body.type}` }, { kind: 'admin' });
      }
      return json(200, { ok: true, pushed });
    }
    case 'cancel-prompt': {
      if (typeof body.id !== 'string') return json(400, { error: 'Invalid request.' });
      await updatePrompt(name, body.id, 'cancel');
      return json(200, { ok: true });
    }
    case 'text-size': {
      if (!TEXT_SIZES.includes(body.size)) return json(400, { error: 'Unknown text size.' });
      await setRemoteTextSize(name, body.size);
      return json(200, { ok: true });
    }
    case 'notifications': {
      if (!['all', 'mentions', 'off'].includes(body.messages)) return json(400, { error: 'Invalid choice.' });
      const current = await getSettings(name);
      await saveSettings(name, { ...current, notifications: { ...current.notifications, messages: body.messages } });
      return json(200, { ok: true });
    }
    case 'quiet-hours': {
      const q = body.quietHours || {};
      const current = await getSettings(name);
      await saveSettings(name, { ...current, notifications: { ...current.notifications, quietHours: { ...current.notifications.quietHours, ...q } } });
      return json(200, { ok: true });
    }
    case 'set-passcode': {
      const passcode = typeof body.passcode === 'string' ? body.passcode : '';
      if (!validNewPasscode(passcode)) return json(400, { error: PASSCODE_RULE });
      if (await passcodeTaken(passcode, name)) return json(400, { error: 'Someone else already uses that passcode. Choose another.' });
      await setPasscode(name, passcode, user.name);
      await endSessions(name);
      await signOutEverywhere(name);
      return json(200, { ok: true });
    }
    case 'reset-passcode': {
      await resetPasscode(name);
      await endSessions(name);
      await signOutEverywhere(name);
      return json(200, { ok: true });
    }
    case 'remove-passkeys': {
      await savePasskeys(name, []);
      return json(200, { ok: true });
    }
    case 'sign-out': {
      await endSessions(name);
      await signOutEverywhere(name);
      return json(200, { ok: true });
    }
    case 'forget-device': {
      if (typeof body.id !== 'string') return json(400, { error: 'Invalid request.' });
      await forgetDevice(name, body.id);
      return json(200, { ok: true });
    }
    default:
      return json(400, { error: 'Unknown action.' });
  }
};
