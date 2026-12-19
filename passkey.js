// Face ID / fingerprint sign-in (WebAuthn passkeys). Talks to netlify/functions/auth.mjs.
// window.ChowaniecPasskey = {
//   available()        -> Promise<bool>  can this phone use Face ID / fingerprint here?
//   label()            -> 'Face ID' | 'fingerprint' | 'Touch ID' | ...   what to call it on this phone
//   register()         -> Promise<{ ok } | { error }>   set it up for the signed-in person on this phone
//   hasPasskey(name)   -> Promise<bool>  has this person set it up (on any phone)?
//   signIn(name)       -> Promise<user | { error } | null>   null = the person cancelled
// }
(function () {
  'use strict';
  if (window.ChowaniecPasskey) return;
  const API = '/.netlify/functions/auth';

  const b64uToBuf = (s) => {
    const pad = '='.repeat((4 - (s.length % 4)) % 4);
    const bin = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer;
  };
  const bufToB64u = (buf) => {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  function platformName() {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Android/.test(ua)) return 'android';
    if (/Macintosh/.test(ua)) return 'mac';
    return 'other';
  }
  function label() {
    const p = platformName();
    if (p === 'ios') return 'Face ID';
    if (p === 'android') return 'fingerprint';
    if (p === 'mac') return 'Touch ID';
    return 'fingerprint or face';
  }
  function deviceName() {
    const p = platformName();
    return p === 'ios' ? 'iPhone' : p === 'android' ? 'Android phone' : p === 'mac' ? 'Mac' : 'Computer';
  }

  async function available() {
    try {
      if (!window.PublicKeyCredential || !window.isSecureContext) return false;
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch (e) {
      return false;
    }
  }

  async function post(body, key) {
    const headers = { 'Content-Type': 'application/json' };
    if (key) headers['X-Chowaniec-Key'] = key;
    const res = await fetch(API, { method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status, data });
    return data;
  }

  function creationOptions(o) {
    if (PublicKeyCredential.parseCreationOptionsFromJSON) return PublicKeyCredential.parseCreationOptionsFromJSON(o);
    return Object.assign({}, o, {
      challenge: b64uToBuf(o.challenge),
      user: Object.assign({}, o.user, { id: b64uToBuf(o.user.id) }),
      excludeCredentials: (o.excludeCredentials || []).map((c) => Object.assign({}, c, { id: b64uToBuf(c.id) }))
    });
  }
  function requestOptions(o) {
    if (PublicKeyCredential.parseRequestOptionsFromJSON) return PublicKeyCredential.parseRequestOptionsFromJSON(o);
    return Object.assign({}, o, {
      challenge: b64uToBuf(o.challenge),
      allowCredentials: (o.allowCredentials || []).map((c) => Object.assign({}, c, { id: b64uToBuf(c.id) }))
    });
  }
  function credentialJSON(cred) {
    try { if (typeof cred.toJSON === 'function') return cred.toJSON(); } catch (e) { /* fall through */ }
    const r = cred.response;
    const out = { id: cred.id, rawId: bufToB64u(cred.rawId), type: cred.type, clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {}, authenticatorAttachment: cred.authenticatorAttachment || undefined, response: { clientDataJSON: bufToB64u(r.clientDataJSON) } };
    if (r.attestationObject) {
      out.response.attestationObject = bufToB64u(r.attestationObject);
      if (r.getTransports) out.response.transports = r.getTransports();
    } else {
      out.response.authenticatorData = bufToB64u(r.authenticatorData);
      out.response.signature = bufToB64u(r.signature);
      if (r.userHandle) out.response.userHandle = bufToB64u(r.userHandle);
    }
    return out;
  }
  const cancelled = (e) => e && (e.name === 'NotAllowedError' || e.name === 'AbortError');

  async function register() {
    const user = window.getChowaniecUser && window.getChowaniecUser();
    if (!user || !user.key) return { error: 'Please sign in first.' };
    try {
      const { options, challengeId } = await post({ action: 'passkey-options' }, user.key);
      const cred = await navigator.credentials.create({ publicKey: creationOptions(options) });
      await post({ action: 'passkey-register', challengeId, response: credentialJSON(cred), device: deviceName() }, user.key);
      try { localStorage.setItem('chowaniec_passkey_here:' + user.name, '1'); } catch (e) { /* ignore */ }
      return { ok: true };
    } catch (e) {
      if (cancelled(e)) return { cancelled: true };
      if (e && e.name === 'InvalidStateError') {
        try { localStorage.setItem('chowaniec_passkey_here:' + user.name, '1'); } catch (x) { /* ignore */ }
        return { ok: true };   // this phone was already set up
      }
      return { error: e.message || 'That didn\u2019t work. Try again.' };
    }
  }

  async function hasPasskey(name) {
    try {
      const res = await fetch(`${API}?name=${encodeURIComponent(name)}`, { cache: 'no-store' });
      const data = await res.json();
      return !!data.passkey;
    } catch (e) {
      return false;
    }
  }

  async function signIn(name) {
    try {
      const { options, challengeId } = await post({ action: 'passkey-login-options', name });
      const cred = await navigator.credentials.get({ publicKey: requestOptions(options) });
      const data = await post({ action: 'passkey-login', name, challengeId, response: credentialJSON(cred), device: deviceName() });
      return Object.assign({ key: data.key, firstTime: !!data.firstTime, custom: !!data.custom }, data.user);
    } catch (e) {
      if (cancelled(e)) return null;
      return { error: e.message || 'That didn\u2019t work. Use your passcode instead.' };
    }
  }

  window.ChowaniecPasskey = { available, label, register, hasPasskey, signIn, deviceName };
})();
