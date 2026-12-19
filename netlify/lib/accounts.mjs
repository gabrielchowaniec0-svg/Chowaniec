// Gabriel's account controls (see /admin/ and netlify/functions/admin.mjs):
//   - which trip accounts are switched on (they start switched OFF until Gabriel turns them on)
//   - "sign out everywhere" for an account
//   - each person's devices, as their app reports them (installed? notifications on? text size?)
//   - prompts Gabriel sends ("Install the app", "Turn on notifications", ...) and whether they were done
//   - settings Gabriel changes for someone that only live on their phone (text size)
// Stored in Netlify Blobs, store "accounts-admin".
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import { PASSCODE_HASHES } from './auth.mjs';

const store = () => getStore({ name: 'accounts-admin', consistency: 'strong' });
const enc = (name) => encodeURIComponent(name);

export const ADMIN_NAME = 'Gabriel';
export const isAdmin = (user) => !!user && user.name === ADMIN_NAME && !user.limited;

export const PROMPT_TYPES = ['install', 'notifications', 'textsize', 'message'];
export const TEXT_SIZES = ['normal', 'large', 'xl', 'huge'];

// Every account (not Guest), once each.
export function accountList() {
  const seen = new Set();
  return Object.values(PASSCODE_HASHES)
    .filter((u) => u.name !== 'Guest' && !seen.has(u.name) && seen.add(u.name))
    .map((u) => ({ name: u.name, host: !!u.host, limited: !!u.limited }));
}
export const accountByName = (name) => accountList().find((a) => a.name === name) || null;

// ---------- on/off switches and sign-out ----------
// { accounts: { Sabina: { enabled: true, signOutAt: 0 } } }
let controlCache = null;
let controlAt = 0;
export async function getControl(fresh) {
  if (!fresh && controlCache && Date.now() - controlAt < 3000) return controlCache;
  const doc = (await store().get('control', { type: 'json' })) || {};
  controlCache = { accounts: doc.accounts || {} };
  controlAt = Date.now();
  return controlCache;
}
async function saveControl(control) {
  await store().setJSON('control', control);
  controlCache = control;
  controlAt = Date.now();
}

// Trip accounts are off unless Gabriel switched them on. Family accounts can't be switched off.
export function isEnabledIn(control, name) {
  const acc = accountByName(name);
  if (!acc || !acc.limited) return true;
  return !!(control.accounts[name] && control.accounts[name].enabled);
}
export async function isPaused(name) {
  return !isEnabledIn(await getControl(), name);
}
export async function pausedNames() {
  const control = await getControl();
  return accountList().filter((a) => !isEnabledIn(control, a.name)).map((a) => a.name);
}
export async function setEnabled(names, enabled) {
  const control = await getControl(true);
  for (const name of names) {
    const acc = accountByName(name);
    if (!acc || !acc.limited) continue;
    control.accounts[name] = { ...(control.accounts[name] || {}), enabled: !!enabled };
  }
  await saveControl(control);
  return control;
}
export async function signOutEverywhere(name) {
  const control = await getControl(true);
  control.accounts[name] = { ...(control.accounts[name] || {}), signOutAt: Date.now() };
  await saveControl(control);
}
export async function signOutAt(name) {
  const c = (await getControl()).accounts[name];
  return (c && c.signOutAt) || 0;
}

// ---------- devices ----------
const DEVICE_ID = /^[a-z0-9-]{8,40}$/;
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
export function cleanDevice(d) {
  if (!d || !DEVICE_ID.test(d.id || '')) return null;
  return {
    id: d.id,
    platform: ['ios', 'android', 'desktop'].includes(d.platform) ? d.platform : 'desktop',
    browser: str(d.browser, 40),
    standalone: !!d.standalone,
    notifications: ['granted', 'denied', 'default', 'unsupported'].includes(d.notifications) ? d.notifications : 'unsupported',
    push: ['enabled', 'disabled', 'denied', 'needs-install', 'unsupported', 'not-configured', 'error'].includes(d.push) ? d.push : 'unsupported',
    textSize: TEXT_SIZES.includes(d.textSize) ? d.textSize : 'normal',
    page: str(d.page, 80)
  };
}
export async function getDevices(name) {
  return (await store().get(`devices/${enc(name)}`, { type: 'json' })) || {};
}
export async function saveDevice(name, device) {
  const all = await getDevices(name);
  const prev = all[device.id];
  // Phones check in every minute: only write when something changed, or every 5 minutes to update "last seen".
  if (prev && Date.now() - prev.lastSeen < 5 * 60 * 1000 && Object.keys(device).every((k) => k === 'page' || prev[k] === device[k])) return;
  all[device.id] = { ...(all[device.id] || {}), ...device, firstSeen: (all[device.id] && all[device.id].firstSeen) || Date.now(), lastSeen: Date.now() };
  // keep the 8 most recently seen
  const kept = Object.values(all).sort((a, b) => b.lastSeen - a.lastSeen).slice(0, 8);
  await store().setJSON(`devices/${enc(name)}`, Object.fromEntries(kept.map((d) => [d.id, d])));
}
export async function forgetDevice(name, id) {
  const all = await getDevices(name);
  delete all[id];
  await store().setJSON(`devices/${enc(name)}`, all);
}

// ---------- prompts ----------
// [{ id, type, text, size, createdAt, status: 'pending'|'done'|'dismissed', doneAt }]
export async function getPrompts(name) {
  return (await store().get(`prompts/${enc(name)}`, { type: 'json' })) || [];
}
async function savePrompts(name, list) {
  await store().setJSON(`prompts/${enc(name)}`, list.slice(-30));
}
export async function addPrompt(name, { type, text, size }) {
  const list = await getPrompts(name);
  // one pending prompt of each kind is enough (a new message always gets its own)
  const keep = type === 'message' ? list : list.filter((p) => !(p.status === 'pending' && p.type === type));
  const prompt = { id: crypto.randomUUID().slice(0, 12), type, text: str(text, 600), size: TEXT_SIZES.includes(size) ? size : '', createdAt: Date.now(), status: 'pending' };
  keep.push(prompt);
  await savePrompts(name, keep);
  return prompt;
}
export async function updatePrompt(name, id, status) {
  const list = await getPrompts(name);
  const p = list.find((x) => x.id === id);
  if (!p) return null;
  if (status === 'cancel') {
    await savePrompts(name, list.filter((x) => x.id !== id));
    return { id, status: 'cancelled' };
  }
  if (p.status === 'pending') { p.status = status; p.doneAt = Date.now(); }
  await savePrompts(name, list);
  return p;
}

// ---------- settings that live on the phone ----------
// { textSize: { value, v } }: the app applies it when v is newer than what it last applied.
export async function getRemote(name) {
  return (await store().get(`remote/${enc(name)}`, { type: 'json' })) || {};
}
export async function setRemoteTextSize(name, value) {
  const remote = await getRemote(name);
  remote.textSize = { value, v: Date.now() };
  await store().setJSON(`remote/${enc(name)}`, remote);
  return remote;
}
export async function setRemoteLanguage(name, value) {
  const remote = await getRemote(name);
  remote.language = { value, v: Date.now() };
  await store().setJSON(`remote/${enc(name)}`, remote);
  return remote;
}

// ---------- one-off commands Gabriel sends to someone's app ----------
// [{ id, type: 'fix'|'open', url?, label?, createdAt, status: 'pending'|'done', doneAt?, report? }]
// The app runs a pending command at its next check-in (within a minute if it's open) and reports back.
export const COMMAND_TYPES = ['fix', 'open'];
export const OPEN_TARGETS = {
  trip: { url: '/group/?room=vacation', label: 'Trip chat' },
  messages: { url: '/messages/', label: 'Messages' },
  settings: { url: '/settings/', label: 'Settings' },
  notifications: { url: '/settings/notifications/', label: 'Notification settings' },
  install: { url: '/get-the-app/', label: 'Install the app' }
};
const COMMAND_TTL = 2 * 24 * 60 * 60 * 1000;
export async function getCommands(name) {
  return (await store().get(`commands/${enc(name)}`, { type: 'json' })) || [];
}
export async function pendingCommands(name) {
  return (await getCommands(name)).filter((c) => c.status === 'pending' && Date.now() - c.createdAt < COMMAND_TTL);
}
export async function addCommand(name, { type, target }) {
  const list = (await getCommands(name)).filter((c) => !(c.status === 'pending' && c.type === type));
  const cmd = { id: crypto.randomUUID().slice(0, 12), type, createdAt: Date.now(), status: 'pending' };
  if (type === 'open') Object.assign(cmd, { target, url: OPEN_TARGETS[target].url, label: OPEN_TARGETS[target].label });
  list.push(cmd);
  await store().setJSON(`commands/${enc(name)}`, list.slice(-12));
  return cmd;
}
export async function finishCommand(name, id, report) {
  const list = await getCommands(name);
  const c = list.find((x) => x.id === id);
  if (!c) return null;
  c.status = 'done';
  c.doneAt = Date.now();
  if (report && typeof report === 'object') {
    c.report = {
      device: str(report.device, 60),
      version: str(report.version, 20),
      notifications: str(report.notifications, 20),
      push: str(report.push, 20),
      cleared: Math.max(0, Math.min(999, Number(report.cleared) || 0))
    };
  }
  await store().setJSON(`commands/${enc(name)}`, list);
  return c;
}

// ---------- test notifications ----------
// { id, sentAt, devices, receivedAt?, device? }: the phone's service worker reports back when it shows the test.
export async function getPushTest(name) {
  return (await store().get(`push-test/${enc(name)}`, { type: 'json' })) || null;
}
export async function startPushTest(name, devices) {
  const test = { id: crypto.randomUUID().slice(0, 12), sentAt: Date.now(), devices };
  await store().setJSON(`push-test/${enc(name)}`, test);
  return test;
}
export async function savePushTest(name, test) {
  // Keep a receipt that already arrived (a fast phone can answer before we finish counting devices).
  const prev = await getPushTest(name);
  const merged = prev && prev.id === test.id ? { ...test, receivedAt: prev.receivedAt, device: prev.device } : test;
  await store().setJSON(`push-test/${enc(name)}`, merged);
  return merged;
}
export async function pushTestReceived(name, id, device) {
  const test = await getPushTest(name);
  if (!test || test.id !== id || test.receivedAt) return false;
  test.receivedAt = Date.now();
  test.device = str(device, 60);
  await store().setJSON(`push-test/${enc(name)}`, test);
  return true;
}

// ---------- trip info card ----------
// { sections: { flights, hotel, plan, emergency, other }, updatedAt }  shown at the top of the trip chat.
export const TRIP_SECTIONS = ['flights', 'hotel', 'plan', 'emergency', 'other'];
export async function getTripInfo() {
  return (await store().get('trip-info', { type: 'json' })) || { sections: {}, updatedAt: 0 };
}
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
// `dates`: { start, end } (YYYY-MM-DD, trip time) and `morning` (send everyone the day's plan at 8 am).
export async function saveTripInfo(sections, { start, end, morning } = {}) {
  const clean = {};
  for (const k of TRIP_SECTIONS) clean[k] = str(sections && sections[k], 2000).trim();
  const s = isDay(start) ? start : '';
  let e = isDay(end) ? end : '';
  if (s && e && e < s) e = s;
  const info = { sections: clean, start: s, end: e || s, morning: morning !== false, updatedAt: Date.now() };
  await store().setJSON('trip-info', info);
  return info;
}
