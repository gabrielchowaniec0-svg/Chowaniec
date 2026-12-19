// Signing in, passcodes and Face ID / fingerprint.
//   GET  ?name=X                                   -> { passkey: bool }   does X have Face ID / fingerprint set up?
//   POST { action: 'signin', name?, passcode, device? } -> { key, user, firstTime }
//   POST { action: 'status' }                      -> { custom, changedAt, passkeys: [...], offered }        (signed in)
//   POST { action: 'change', current, next }       -> { key }   choose a new passcode; signs out every other device
//   POST { action: 'offered' }                     -> { ok }    the "keep your account safe" step was shown
//   POST { action: 'passkey-options', device? }    -> { options, challengeId }                                 (signed in)
//   POST { action: 'passkey-register', response, challengeId, device? } -> { ok }
//   POST { action: 'passkey-remove', id }          -> { ok }
//   POST { action: 'passkey-login-options', name } -> { options, challengeId }
//   POST { action: 'passkey-login', name, response, challengeId, device? } -> { key, user }
//   POST { action: 'signout' }                     -> { ok }    ends this device's session
import {
  generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse
} from '@simplewebauthn/server';
import { getUser, json } from '../lib/auth.mjs';
import {
  getState, checkPasscode, accountInfo, createSession, setPasscode, validNewPasscode, passcodeTaken, PASSCODE_RULE,
  markOffered, endSessions, endSession, lockedFor, noteFailure, clearFailures, getPasskeys, savePasskeys,
  saveChallenge, takeChallenge, hasCustomPasscode
} from '../lib/credentials.mjs';
import { isPaused, getRemote } from '../lib/accounts.mjs';

const RP_NAME = 'Chowaniec';
function rp(req) {
  const url = new URL(req.url);
  const host = req.headers.get('x-forwarded-host') || url.host;
  const hostname = host.split(':')[0];
  const proto = hostname === 'localhost' ? url.protocol : 'https:';
  return { rpID: hostname, origin: `${proto}//${host}` };
}
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => new Uint8Array(Buffer.from(s, 'base64url'));

async function signedInReply(name, key, extra) {
  const [state, remote] = await Promise.all([getState(), getRemote(name)]);
  const lang = remote.language && remote.language.value;
  return json(200, { key, user: { ...accountInfo(name), ...(lang ? { lang } : {}) }, firstTime: !state.offered[name], custom: hasCustomPasscode(state, name), ...extra });
}

export default async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const name = url.searchParams.get('name') || '';
    if (!accountInfo(name)) return json(200, { passkey: false });
    return json(200, { passkey: (await getPasskeys(name)).length > 0 });
  }
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  let body;
  try { body = await req.json(); } catch (e) { return json(400, { error: 'Invalid request.' }); }
  if (!body || typeof body !== 'object') return json(400, { error: 'Invalid request.' });
  const device = typeof body.device === 'string' ? body.device : (req.headers.get('user-agent') || '');

  // ---------- signing in ----------
  if (body.action === 'signin') {
    const name = typeof body.name === 'string' && accountInfo(body.name) ? body.name : null;
    if (typeof body.passcode !== 'string' || !body.passcode.trim()) return json(400, { error: 'Type your passcode first.' });
    const wait = await lockedFor(name);
    if (wait) return json(429, { error: `Too many tries. Wait ${wait} minute${wait === 1 ? '' : 's'} and try again.` });
    const hit = await checkPasscode(body.passcode, name);
    if (!hit) {
      await noteFailure(name);
      return json(401, { error: 'wrong' });
    }
    await clearFailures(name);
    const info = accountInfo(hit.name);
    if (info.limited && await isPaused(hit.name)) return json(403, { error: `${hit.name}\u2019s account is switched off for now. Gabriel will switch it on soon.`, paused: true });
    const key = hit.staticKey || await createSession(hit.name, 'passcode', device);
    return signedInReply(hit.name, key);
  }

  if (body.action === 'passkey-login-options') {
    const name = typeof body.name === 'string' && accountInfo(body.name) ? body.name : null;
    if (!name) return json(400, { error: 'Pick your name first.' });
    const keys = await getPasskeys(name);
    if (!keys.length) return json(404, { error: 'Face ID or fingerprint isn\u2019t set up for this account yet.' });
    const { rpID } = rp(req);
    const options = await generateAuthenticationOptions({
      rpID, userVerification: 'required',
      allowCredentials: keys.map((k) => ({ id: k.id, transports: k.transports }))
    });
    const challengeId = await saveChallenge({ challenge: options.challenge, name, kind: 'login' });
    return json(200, { options, challengeId });
  }

  if (body.action === 'passkey-login') {
    const c = await takeChallenge(body.challengeId);
    if (!c || c.kind !== 'login' || c.name !== body.name) return json(400, { error: 'That took too long. Try again.' });
    const keys = await getPasskeys(c.name);
    const resp = body.response;
    const cred = resp && keys.find((k) => k.id === resp.id);
    if (!cred) return json(401, { error: 'This phone\u2019s Face ID or fingerprint isn\u2019t set up for this account.' });
    const { rpID, origin } = rp(req);
    let v;
    try {
      v = await verifyAuthenticationResponse({
        response: resp, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
        credential: { id: cred.id, publicKey: fromB64u(cred.publicKey), counter: cred.counter || 0, transports: cred.transports }
      });
    } catch (e) {
      return json(401, { error: 'That didn\u2019t work. Try again, or use your passcode.' });
    }
    if (!v.verified) return json(401, { error: 'That didn\u2019t work. Try again, or use your passcode.' });
    cred.counter = v.authenticationInfo.newCounter;
    cred.lastUsed = Date.now();
    await savePasskeys(c.name, keys);
    if (accountInfo(c.name).limited && await isPaused(c.name)) return json(403, { error: `${c.name}\u2019s account is switched off for now.`, paused: true });
    return signedInReply(c.name, await createSession(c.name, 'passkey', device));
  }

  // ---------- everything below needs a signed-in person ----------
  const user = await getUser(req);
  if (!user || user.name === 'Guest') return json(401, { error: 'Please sign in again.' });

  switch (body.action) {
    case 'status': {
      const state = await getState(true);
      const keys = await getPasskeys(user.name);
      const custom = state.passcodes[user.name];
      return json(200, {
        custom: !!custom, changedAt: custom ? custom.changedAt : 0, changedBy: custom ? custom.by : '',
        offered: !!state.offered[user.name],
        passkeys: keys.map((k) => ({ id: k.id, device: k.device, createdAt: k.createdAt, lastUsed: k.lastUsed || 0 }))
      });
    }
    case 'offered': {
      await markOffered(user.name);
      return json(200, { ok: true });
    }
    case 'change': {
      if (!validNewPasscode(body.next)) return json(400, { error: PASSCODE_RULE });
      const ok = await checkPasscode(String(body.current || ''), user.name);
      if (!ok) return json(401, { error: 'Your current passcode isn\u2019t right.' });
      if (await passcodeTaken(body.next, user.name)) return json(400, { error: 'Choose a different passcode.' });
      await setPasscode(user.name, body.next, user.name);
      const key = await createSession(user.name, 'passcode', device);
      await endSessions(user.name, key);
      return json(200, { key, user: accountInfo(user.name) });
    }
    case 'signout': {
      await endSession(user.key);
      return json(200, { ok: true });
    }
    case 'passkey-options': {
      const { rpID } = rp(req);
      const existing = await getPasskeys(user.name);
      const options = await generateRegistrationOptions({
        rpName: RP_NAME, rpID, userName: user.name, userDisplayName: user.name,
        userID: new TextEncoder().encode(`chowaniec:${user.name}`),
        attestationType: 'none',
        excludeCredentials: existing.map((k) => ({ id: k.id, transports: k.transports })),
        authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' }
      });
      const challengeId = await saveChallenge({ challenge: options.challenge, name: user.name, kind: 'register' });
      return json(200, { options, challengeId });
    }
    case 'passkey-register': {
      const c = await takeChallenge(body.challengeId);
      if (!c || c.kind !== 'register' || c.name !== user.name) return json(400, { error: 'That took too long. Try again.' });
      const { rpID, origin } = rp(req);
      let v;
      try {
        v = await verifyRegistrationResponse({ response: body.response, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
      } catch (e) {
        return json(400, { error: 'That didn\u2019t work. Try again.' });
      }
      if (!v.verified || !v.registrationInfo) return json(400, { error: 'That didn\u2019t work. Try again.' });
      const { credential } = v.registrationInfo;
      const keys = (await getPasskeys(user.name)).filter((k) => k.id !== credential.id);
      keys.push({ id: credential.id, publicKey: b64u(credential.publicKey), counter: credential.counter, transports: credential.transports || body.response.response?.transports || [], createdAt: Date.now(), device: String(body.device || '').slice(0, 60) });
      await savePasskeys(user.name, keys);
      return json(200, { ok: true });
    }
    case 'passkey-remove': {
      const keys = await getPasskeys(user.name);
      await savePasskeys(user.name, keys.filter((k) => k.id !== body.id));
      return json(200, { ok: true });
    }
    default:
      return json(400, { error: 'Unknown action.' });
  }
};
