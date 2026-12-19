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
//   POST { action: 'fix', name }                                      refresh their app to the newest version, clear anything stuck
//   POST { action: 'open', name, target, push? }                      open a screen on their phone (see OPEN_TARGETS)
//   POST { action: 'test-push', name }                                send a test notification; their phone reports when it arrives
//   POST { action: 'language', name, lang: 'en'|'pl' }                the app's language (trip accounts)
//   POST { action: 'trip-info', sections: { flights, hotel, plan, emergency, other }, start, end, morning }   the card at the top of the trip chat
import { getUser, json } from '../lib/auth.mjs';
import {
  isAdmin, accountList, accountByName, getControl, isEnabledIn, setEnabled, signOutEverywhere,
  getDevices, forgetDevice, getPrompts, addPrompt, updatePrompt, getRemote, setRemoteTextSize, PROMPT_TYPES, TEXT_SIZES,
  setRemoteLanguage, getCommands, addCommand, OPEN_TARGETS, getPushTest, startPushTest, savePushTest, getTripInfo, saveTripInfo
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

const PROMPT_PUSH_PL = {
  install: { title: 'Gabriel: zainstaluj aplikację', body: 'Otwórz Chowaniec i wykonaj kroki, żeby dodać aplikację do ekranu głównego.' },
  notifications: { title: 'Gabriel: włącz powiadomienia', body: 'Otwórz Chowaniec i dotknij „Włącz powiadomienia”.' },
  textsize: { title: 'Gabriel: wielkość tekstu', body: 'Otwórz Chowaniec, żeby wybrać wielkość tekstu.' },
  message: { title: 'Wiadomość od Gabriela', body: '' }
};
const TARGET_PL = { trip: 'czat wyjazdowy', messages: 'wiadomości', settings: 'ustawienia', notifications: 'ustawienia powiadomień', install: 'instalację aplikacji' };

// Sends Gabriel's notifications in each person's language (Polish for trip accounts set to Polish).
async function pushInLanguage(names, make) {
  const langs = await Promise.all(names.map(async (n) => { const r = await getRemote(n); return r.language && r.language.value === 'pl' ? 'pl' : 'en'; }));
  let sent = 0;
  for (const lang of ['en', 'pl']) {
    const group = names.filter((n, i) => langs[i] === lang);
    if (group.length) sent += await sendPush(group, make(lang), { kind: 'admin' });
  }
  return sent;
}

async function person(acc, control) {
  const [devices, prompts, settings, remote, auth, passkeys, sessions, commands, pushTest] = await Promise.all([getDevices(acc.name), getPrompts(acc.name), getSettings(acc.name), getRemote(acc.name), getState(), getPasskeys(acc.name), listSessions(acc.name), getCommands(acc.name), getPushTest(acc.name)]);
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
    sessions: sessions.length,
    commands: commands.slice(-6).reverse(),
    pushTest
  };
}

export default async (req) => {
  const user = await getUser(req);
  if (!user) return json(401, { error: 'Please sign in again.' });
  if (!isAdmin(user)) return json(403, { error: 'Only Gabriel can manage accounts.' });

  if (req.method === 'GET') {
    const control = await getControl(true);
    const people = await Promise.all(accountList().filter((a) => a.name !== user.name).map((a) => person(a, control)));
    return json(200, { people, pushReady: !!pushConfig(), now: Date.now(), tripInfo: await getTripInfo(), openTargets: OPEN_TARGETS });
  }
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  let body;
  try { body = await req.json(); } catch (e) { return json(400, { error: 'Invalid request.' }); }
  if (!body || typeof body !== 'object') return json(400, { error: 'Invalid request.' });
  if (body.action === 'trip-info') {
    return json(200, { ok: true, info: await saveTripInfo(body.sections || {}, { start: body.start, end: body.end, morning: body.morning }) });
  }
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
        pushed = await pushInLanguage(names, (lang) => {
          const p = (lang === 'pl' ? PROMPT_PUSH_PL : PROMPT_PUSH)[body.type];
          return { title: p.title, body: body.type === 'message' ? text.slice(0, 180) : p.body, url: '/', tag: `admin-${body.type}` };
        });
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
    case 'fix': {
      return json(200, { ok: true, command: await addCommand(name, { type: 'fix' }) });
    }
    case 'open': {
      if (!OPEN_TARGETS[body.target]) return json(400, { error: 'Unknown screen.' });
      const command = await addCommand(name, { type: 'open', target: body.target });
      let pushed = 0;
      if (body.push && pushConfig()) {
        pushed = await pushInLanguage([name], (lang) => (lang === 'pl'
          ? { title: 'Gabriel coś dla Ciebie otworzył', body: `Dotknij, aby otworzyć: ${TARGET_PL[body.target]}.`, url: OPEN_TARGETS[body.target].url, tag: 'admin-open' }
          : { title: 'Gabriel opened something for you', body: `Tap to open ${OPEN_TARGETS[body.target].label}.`, url: OPEN_TARGETS[body.target].url, tag: 'admin-open' }));
      }
      return json(200, { ok: true, command, pushed });
    }
    case 'test-push': {
      if (!pushConfig()) return json(400, { error: 'Notifications aren’t set up on the server yet.' });
      const test = await startPushTest(name, 0);
      const sent = await pushInLanguage([name], (lang) => (lang === 'pl'
        ? { title: 'Test od Gabriela', body: 'Jeśli to widzisz, powiadomienia działają. Nic nie musisz robić.', url: '/', tag: 'admin-test', receipt: test.id }
        : { title: 'Test from Gabriel', body: 'If you can see this, notifications work. You don’t need to do anything.', url: '/', tag: 'admin-test', receipt: test.id }));
      const saved = await savePushTest(name, { ...test, devices: sent });
      return json(200, { ok: true, test: saved });
    }
    case 'language': {
      if (!['en', 'pl'].includes(body.lang)) return json(400, { error: 'Unknown language.' });
      await setRemoteLanguage(name, body.lang);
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
