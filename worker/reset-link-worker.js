// Deployed on Cloudflare Free. Cloudflare Worker (free tier) that lets the
// admin generate a Firebase password-reset LINK from inside the app, for
// non-real email-style usernames. The admin sends the link via WhatsApp;
// the recipient opens the app reset page (prototype/reset.html) and sets a
// new password. No email is sent and no billing/Blaze is needed.
//
// Secrets come ONLY from Worker environment secrets (wrangler secret put):
//   FIREBASE_SERVICE_ACCOUNT_JSON  - service-account JSON (server secret)
//   ADMIN_EMAILS                   - bootstrap global-admin fallback;
//                                    admins/{uid} is the live registry.
//                                    A household manager (owner role) is
//                                    authorized per household instead, via
//                                    their own ID token + Firestore rules.
//   ALLOWED_ORIGIN                 - e.g. https://pinhas-family.github.io
//   CONTINUE_URL                   - app reset page URL
// Never put the service account in client code or in this repo.
//
// Flow: app sends admin's Firebase ID token -> worker verifies signature
// (Google JWKS), issuer, audience, expiry and admin allowlist -> mints an
// OAuth2 token from the service account -> Identity Toolkit
// accounts:sendOobCode with returnOobLink=true -> returns the one-time link.

const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': origin || 'null',
      'cache-control': 'no-store',
    },
  });
}

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
    .padEnd(Math.ceil(s.length / 4) * 4, '=');
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function b64url(bytes) {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeJwtPart(part) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
}

export async function verifyIdToken(token, env, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const subtle = (deps.crypto || crypto).subtle;
  const now = deps.now ? deps.now() : Math.floor(Date.now() / 1000);
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('bad_token');
  const header = decodeJwtPart(parts[0]);
  const payload = decodeJwtPart(parts[1]);
  if (header.alg !== 'RS256') throw new Error('bad_alg');
  const projectId = env.FIREBASE_PROJECT_ID;
  if (payload.aud !== projectId) throw new Error('bad_aud');
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('bad_iss');
  }
  if (!payload.exp || payload.exp <= now) throw new Error('expired');
  if (!payload.sub) throw new Error('no_sub');
  const jwksRes = await fetchFn(JWKS_URL);
  if (!jwksRes.ok) throw new Error('jwks_failed');
  const jwks = await jwksRes.json();
  const jwk = (jwks.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('unknown_kid');
  const key = await subtle.importKey(
    'jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await subtle.verify(
    'RSASSA-PKCS1-v1_5', key,
    b64urlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new Error('bad_signature');
  return payload;
}

export function isAdminPayload(payload, env) {
  const allow = String(env.ADMIN_EMAILS || '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return Boolean(payload && payload.email &&
    allow.includes(String(payload.email).toLowerCase()));
}

// Household-manager authorization (issue #14): the global admin is Ehud
// only. A household manager (members/{uid}.role == 'owner', active) may
// create accounts/invites and mint login codes / reset links only for
// people of their own household. Verification reads Firestore with the
// caller's own ID token, so security rules remain the authority and the
// service account needs no extra IAM. Client-supplied householdId is
// never trusted on its own.
function firestoreField(fields, name) {
  const f = (fields || {})[name] || {};
  if ('stringValue' in f) return f.stringValue;
  if ('booleanValue' in f) return f.booleanValue;
  if ('timestampValue' in f) return f.timestampValue;
  if ('integerValue' in f) return Number(f.integerValue);
  return undefined;
}
async function firestoreGetAsUser(path, token, env, deps) {
  const fetchFn = deps.fetch || fetch;
  const res = await fetchFn(
    `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}` +
    `/databases/(default)/documents/${path}`,
    { headers: { authorization: 'Bearer ' + token,
        'x-goog-user-project': env.FIREBASE_PROJECT_ID } });
  if (!res.ok) return null;
  return res.json();
}
// Global-admin status (issue #15) is the admins/{uid} registry, checked
// with the caller's own token (rules allow reading your own doc), so a
// newly granted admin works in the Worker too and a removed admin stops
// working. ADMIN_EMAILS is only a bootstrap fallback when no registry
// doc exists yet; an existing inactive doc wins over the allowlist.
export async function isGlobalAdmin(payload, token, env, deps = {}) {
  if (!payload?.sub || !token) return false;
  const fetchFn = deps.fetch || fetch;
  let res;
  try {
    res = await fetchFn(
      `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}` +
      `/databases/(default)/documents/admins/${payload.sub}`,
      { headers: { authorization: 'Bearer ' + token,
          'x-goog-user-project': env.FIREBASE_PROJECT_ID } });
  } catch { return false; }
  if (res.status === 404) return isAdminPayload(payload, env);
  if (!res.ok) return false;
  const data = await res.json().catch(() => null);
  if (!data) return false;
  const minAuthTime = firestoreField(data.fields, 'minAuthTime');
  return firestoreField(data.fields, 'active') === true &&
    Number.isInteger(minAuthTime) &&
    Number(payload.auth_time || 0) >= minAuthTime;
}
export async function isHouseholdManager(payload, token, householdId, env, deps = {}) {
  if (!payload?.sub || !token || !/^[A-Za-z0-9_-]{1,128}$/.test(String(householdId || ''))) {
    return false;
  }
  const mine = await firestoreGetAsUser(
    `households/${householdId}/members/${payload.sub}`, token, env, deps);
  return Boolean(mine && firestoreField(mine.fields, 'active') === true &&
    firestoreField(mine.fields, 'role') === 'owner');
}
export async function findTargetInHousehold(token, householdId, email, env, deps = {}) {
  const target = String(email || '').trim().toLowerCase();
  for (const col of ['members', 'invites']) {
    const data = await firestoreGetAsUser(
      `households/${householdId}/${col}?pageSize=100`, token, env, deps);
    for (const doc of data?.documents || []) {
      if (String(firestoreField(doc.fields, 'emailLower') || '').toLowerCase() !== target) continue;
      if (col === 'members' && firestoreField(doc.fields, 'active') === true) {
        const uid = firestoreField(doc.fields, 'uid') ||
          decodeURIComponent(String(doc.name || '').split('/').pop() || '');
        return { found: true, uid: uid || null };
      }
      if (col === 'invites' && firestoreField(doc.fields, 'status') === 'pending') {
        const exp = Date.parse(firestoreField(doc.fields, 'expiresAt') || '');
        if (!Number.isNaN(exp) && exp > (deps.nowMs ? deps.nowMs() : Date.now())) {
          return { found: true, uid: null };
        }
      }
    }
  }
  return { found: false, uid: null };
}
export async function targetInHousehold(token, householdId, email, env, deps = {}) {
  return (await findTargetInHousehold(token, householdId, email, env, deps)).found;
}
// Issue #101: a household manager must never mint a login code or a
// password-reset link for a global admin in their household; that would
// let the manager sign in as the admin. The admins registry is read
// with the Worker service account (a manager token cannot read another
// person's registry doc under the rules). Unknown or unreadable admin
// status fails closed for managers; a global-admin caller is unaffected.
export async function targetIsGlobalAdmin(email, target, env, deps = {}) {
  const targetEmail = String(email || '').trim().toLowerCase();
  if (isAdminPayload({ email: targetEmail }, env)) return true;
  let uid = target?.uid || null;
  if (!uid) {
    uid = await (deps.lookupUidWithRecovery || lookupUidWithRecovery)(
      targetEmail, env, deps).catch(() => null);
  }
  if (!uid) return true;
  const fetchFn = deps.fetch || fetch;
  let res;
  try {
    const accessToken = deps.accessToken ||
      await serviceAccountAccessToken(env, deps);
    res = await fetchFn(
      `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}` +
      `/databases/(default)/documents/admins/${encodeURIComponent(uid)}`,
      { headers: { authorization: 'Bearer ' + accessToken,
          'x-goog-user-project': env.FIREBASE_PROJECT_ID } });
  } catch { return true; }
  if (res.status === 404) return false;
  if (!res.ok) return true;
  const data = await res.json().catch(() => null);
  if (!data) return true;
  return firestoreField(data.fields, 'active') === true;
}
export async function authorizeManagement(payload, token, path, body, env, deps = {}) {
  if (await (deps.isGlobalAdmin || isGlobalAdmin)(payload, token, env, deps)) return true;
  const householdId = String(body?.householdId || '');
  if (!(deps.isHouseholdManager || isHouseholdManager)(
        payload, token, householdId, env, deps)) return false;
  // Creating a brand-new account for an invite into my household: the
  // invite itself is then created by the client under Firestore rules.
  if (path === '/create-user') return true;
  const target = await (deps.findTargetInHousehold || findTargetInHousehold)(
    token, householdId, body?.email, env, deps);
  if (!target.found) return false;
  return !(await (deps.targetIsGlobalAdmin || targetIsGlobalAdmin)(
    body?.email, target, env, deps));
}

// Mint OAuth2 access token from service-account secret (RS256 JWT grant).
export async function serviceAccountAccessToken(env, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const subtle = (deps.crypto || crypto).subtle;
  const now = deps.now ? deps.now() : Math.floor(Date.now() / 1000);
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const enc = (obj) => b64url(new TextEncoder().encode(JSON.stringify(obj)));
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/identitytoolkit ' +
           'https://www.googleapis.com/auth/firebase ' +
           'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now, exp: now + 3600,
  })}`;
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s/g, '');
  const der = b64urlToBytes(pem.replace(/\+/g, '-').replace(/\//g, '_'));
  const key = await subtle.importKey(
    'pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await subtle.sign(
    'RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const assertion = `${unsigned}.${b64url(sig)}`;
  const res = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) throw new Error('oauth_failed');
  const data = await res.json();
  if (!data.access_token) throw new Error('oauth_failed');
  return data.access_token;
}

// Equivalent of Admin SDK generatePasswordResetLink via REST.
export async function generateResetLink(email, env, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const accessToken = deps.accessToken ||
    await serviceAccountAccessToken(env, deps);
  const res = await fetchFn(
    'https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${accessToken}`,
        'x-goog-user-project': env.FIREBASE_PROJECT_ID,
      },
      body: JSON.stringify({
        requestType: 'PASSWORD_RESET',
        email,
        returnOobLink: true,
        continueUrl: env.CONTINUE_URL,
      }),
    });
  if (!res.ok) throw new Error('oob_failed');
  const data = await res.json();
  if (!data.oobLink) throw new Error('oob_failed');
  return data.oobLink;
}


// Admin creates a login account with a random temporary password nobody
// knows; the member sets their own password via the reset link.
export async function createUserAccount(email, env, deps = {}) {
  // Issue #104: a member who verified a real email no longer has the
  // username as their account email. Resolve the existing account first
  // (including the recovery mapping) so inviting them again reuses the
  // same uid instead of creating a second account under the username.
  const existingUid = await (deps.lookupUidWithRecovery || lookupUidWithRecovery)(
    email, env, deps).catch(() => null);
  if (existingUid) return { created: false, exists: true, uid: existingUid };
  const fetchFn = deps.fetch || fetch;
  const accessToken = deps.accessToken ||
    await serviceAccountAccessToken(env, deps);
  const rand = new Uint8Array(24);
  (deps.crypto || crypto).getRandomValues(rand);
  const tempPassword = b64url(rand) + 'Aa1!';
  const res = await fetchFn(
    `https://identitytoolkit.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/accounts`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${accessToken}`,
        'x-goog-user-project': env.FIREBASE_PROJECT_ID,
      },
      body: JSON.stringify({ email, password: tempPassword, emailVerified: false }),
    });
  if (res.status === 409) return { created: false, exists: true,
    uid: await (deps.lookupUidWithRecovery || lookupUidWithRecovery)(email, env, deps).catch(() => null) };
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = String(data?.error?.message || '');
    if (msg.includes('EMAIL_EXISTS')) return { created: false, exists: true,
      uid: await (deps.lookupUidWithRecovery || lookupUidWithRecovery)(email, env, deps).catch(() => null) };
    throw new Error('create_failed');
  }
  const data = await res.json();
  return { created: true, uid: data.localId };
}

// Simple in-isolate rate limit (best effort; also enable Cloudflare rate
// limiting rules on deploy). Keyed by admin uid.
const hits = new Map();
export function rateLimited(uid, nowMs, limit = 10, windowMs = 3600_000) {
  const arr = (hits.get(uid) || []).filter((t) => nowMs - t < windowMs);
  if (arr.length >= limit) { hits.set(uid, arr); return true; }
  arr.push(nowMs); hits.set(uid, arr); return false;
}


// ---- One-time login code (no password, no real email) ----
// Admin creates an 8-digit code for an EXISTING account and sends it by
// private WhatsApp. The person types username + code and is signed in to
// the same account via a Firebase custom token; the phone stays signed in.
// Only a peppered hash is stored (Firestore loginCodes/{email}, default-deny
// in rules, reachable only by this Worker's service account). The code is
// never logged. Deploying this needs: LOGIN_CODE_PEPPER secret and the
// service account granted Firestore access (datastore) - approval first.
export const LOGIN_CODE_TTL_MS = 48 * 3600_000;
export const LOGIN_CODE_MAX_ATTEMPTS = 5;

export function normalizeLoginCode(code) {
  const digits = String(code || '').replace(/\s/g, '');
  return /^\d{8}$/.test(digits) ? digits : null;
}

export async function hashLoginCode(email, code, env, deps = {}) {
  const pepper = env.LOGIN_CODE_PEPPER || '';
  if (!pepper) throw new Error('login_code_not_configured');
  const subtle = (deps.crypto || crypto).subtle;
  const data = new TextEncoder().encode(`${pepper}:${email}:${code}`);
  const digest = await subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a, b) {
  const x = String(a || ''), y = String(b || '');
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  }
  return diff === 0;
}

// Default store: Firestore REST with the service-account token.
function firestoreLoginCodeStore(env, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const docUrl = (email) =>
    `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}` +
    `/databases/(default)/documents/loginCodes/${encodeURIComponent(email)}`;
  const fields = (r) => ({
    codeHash: { stringValue: r.codeHash },
    expiresAtMs: { integerValue: String(r.expiresAtMs) },
    attempts: { integerValue: String(r.attempts || 0) },
    used: { booleanValue: Boolean(r.used) },
    createdByUid: { stringValue: r.createdByUid || '' },
    createdAtMs: { integerValue: String(r.createdAtMs || 0) },
  });
  async function call(email, method, record) {
    const accessToken = deps.accessToken || await serviceAccountAccessToken(env, deps);
    const mask = record
      ? '?' + Object.keys(fields(record)).map((k) => `updateMask.fieldPaths=${k}`).join('&')
      : '';
    const res = await fetchFn(docUrl(email) + mask, {
      method,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${accessToken}`,
        'x-goog-user-project': env.FIREBASE_PROJECT_ID,
      },
      body: record ? JSON.stringify({ fields: fields(record) }) : undefined,
    });
    return res;
  }
  return {
    async get(email) {
      const res = await call(email, 'GET');
      if (res.status === 404) return null;
      if (!res.ok) throw new Error('login_code_store_failed');
      const f = (await res.json()).fields || {};
      return {
        codeHash: f.codeHash?.stringValue || '',
        expiresAtMs: Number(f.expiresAtMs?.integerValue || 0),
        attempts: Number(f.attempts?.integerValue || 0),
        used: Boolean(f.used?.booleanValue),
      };
    },
    async put(email, record) {
      const res = await call(email, 'PATCH', record);
      if (!res.ok) throw new Error('login_code_store_failed');
    },
    async patch(email, partial) {
      const current = await this.get(email);
      if (!current) return;
      await this.put(email, { ...current, ...partial });
    },
  };
}

export async function lookupUserUid(email, env, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const accessToken = deps.accessToken || await serviceAccountAccessToken(env, deps);
  const res = await fetchFn(
    `https://identitytoolkit.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/accounts:lookup`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${accessToken}`,
        'x-goog-user-project': env.FIREBASE_PROJECT_ID,
      },
      body: JSON.stringify({ email: [email] }),
    });
  if (!res.ok) throw new Error('lookup_failed');
  const data = await res.json();
  const user = (data.users || [])[0];
  if (!user || user.disabled) return null;
  return user.localId;
}

export async function mintCustomToken(uid, env, deps = {}) {
  const subtle = (deps.crypto || crypto).subtle;
  const now = deps.now ? deps.now() : Math.floor(Date.now() / 1000);
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const enc = (obj) => b64url(new TextEncoder().encode(JSON.stringify(obj)));
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
    iss: sa.client_email,
    sub: sa.client_email,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: now, exp: now + 3600, uid,
  })}`;
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s/g, '');
  const der = b64urlToBytes(pem.replace(/\+/g, '-').replace(/\//g, '_'));
  const key = await subtle.importKey(
    'pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await subtle.sign(
    'RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${b64url(sig)}`;
}

export async function createLoginCode(email, env, deps = {}, adminUid = '') {
  const uid = await (deps.lookupUidWithRecovery || lookupUidWithRecovery)(email, env, deps);
  if (!uid) throw new Error('user_not_found');
  const rand = new Uint32Array(1);
  (deps.crypto || crypto).getRandomValues(rand);
  const code = String(rand[0] % 100_000_000).padStart(8, '0');
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  const store = deps.loginCodeStore || firestoreLoginCodeStore(env, deps);
  await store.put(email, {
    codeHash: await hashLoginCode(email, code, env, deps),
    expiresAtMs: nowMs + LOGIN_CODE_TTL_MS,
    attempts: 0, used: false, createdByUid: adminUid, createdAtMs: nowMs,
  });
  return { code, expiresAtMs: nowMs + LOGIN_CODE_TTL_MS };
}

export async function redeemLoginCode(email, code, env, deps = {}) {
  const normalized = normalizeLoginCode(code);
  if (!normalized) throw new Error('bad_code');
  const store = deps.loginCodeStore || firestoreLoginCodeStore(env, deps);
  const record = await store.get(email);
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  if (!record || record.used || record.expiresAtMs <= nowMs ||
      (record.attempts || 0) >= LOGIN_CODE_MAX_ATTEMPTS) {
    throw new Error('bad_code');
  }
  const hash = await hashLoginCode(email, normalized, env, deps);
  if (!timingSafeEqual(hash, record.codeHash)) {
    const attempts = (record.attempts || 0) + 1;
    await store.patch(email, {
      attempts, used: attempts >= LOGIN_CODE_MAX_ATTEMPTS,
    });
    throw new Error('bad_code');
  }
  // Burn the code before minting, so it can never be replayed.
  await store.patch(email, { used: true });
  const uid = await (deps.lookupUidWithRecovery || lookupUidWithRecovery)(email, env, deps);
  if (!uid) throw new Error('bad_code');
  const token = await (deps.mintCustomToken || mintCustomToken)(uid, env, deps);
  return { token };
}


// ---- Optional real recovery email (issue #18) ----
// A member may add a real email in the personal area. Firebase verifies
// it (verifyBeforeUpdateEmail) and it becomes the account email; the
// first.family username keeps working through this mapping, stored
// default-deny in recoveryEmails/{fakeEmail} (service account only, the
// real email is never exposed to clients). Forgot-password then sends
// the reset link to the real email; without one, a manager code is used.
export function isRealEmail(email) {
  const v = String(email || '').trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) && !v.endsWith('.shoppinglist');
}
function firestoreRecoveryStore(env, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const docUrl = (email) =>
    `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}` +
    `/databases/(default)/documents/recoveryEmails/${encodeURIComponent(email)}`;
  async function call(email, method, record) {
    const accessToken = deps.accessToken || await serviceAccountAccessToken(env, deps);
    const res = await fetchFn(docUrl(email), {
      method,
      headers: { 'content-type': 'application/json',
        authorization: `Bearer ${accessToken}`,
        'x-goog-user-project': env.FIREBASE_PROJECT_ID },
      body: record ? JSON.stringify({ fields: {
        realEmail: { stringValue: record.realEmail },
        uid: { stringValue: record.uid },
        updatedAtMs: { integerValue: String(record.updatedAtMs || 0) },
      } }) : undefined,
    });
    return res;
  }
  return {
    async get(email) {
      const res = await call(email, 'GET');
      if (res.status === 404) return null;
      if (!res.ok) throw new Error('recovery_store_failed');
      const f = (await res.json()).fields || {};
      return { realEmail: f.realEmail?.stringValue || '', uid: f.uid?.stringValue || '' };
    },
    async put(email, record) {
      const res = await call(email, 'PATCH', record);
      if (!res.ok) throw new Error('recovery_store_failed');
    },
  };
}
export async function registerRecoveryEmail(payload, realEmail, env, deps = {}) {
  const fakeEmail = String(payload?.email || '').trim().toLowerCase();
  const real = String(realEmail || '').trim().toLowerCase();
  if (!fakeEmail.endsWith('.shoppinglist') || !isRealEmail(real) || !payload?.sub) {
    throw new Error('bad_recovery_email');
  }
  const store = deps.recoveryStore || firestoreRecoveryStore(env, deps);
  await store.put(fakeEmail, { realEmail: real, uid: payload.sub,
    updatedAtMs: deps.nowMs ? deps.nowMs() : Date.now() });
  return { ok: true };
}
export async function sendForgotPassword(email, env, deps = {}) {
  const target = String(email || '').trim().toLowerCase();
  if (isRealEmail(target)) {
    await (deps.sendResetEmail || sendResetEmail)(target, env, deps);
    return { ok: true };
  }
  if (!target.endsWith('.shoppinglist')) return { ok: true };
  const store = deps.recoveryStore || firestoreRecoveryStore(env, deps);
  const mapping = await store.get(target).catch(() => null);
  if (mapping && isRealEmail(mapping.realEmail)) {
    // Only works once Firebase verification moved the account email;
    // before that it fails silently and the manager-code path applies.
    await (deps.sendResetEmail || sendResetEmail)(mapping.realEmail, env, deps)
      .catch(() => {});
  }
  return { ok: true };
}
export async function sendResetEmail(email, env, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const accessToken = deps.accessToken || await serviceAccountAccessToken(env, deps);
  const res = await fetchFn(
    'https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode', {
      method: 'POST',
      headers: { 'content-type': 'application/json',
        authorization: `Bearer ${accessToken}`,
        'x-goog-user-project': env.FIREBASE_PROJECT_ID },
      body: JSON.stringify({ requestType: 'PASSWORD_RESET', email,
        continueUrl: env.CONTINUE_URL }),
    });
  if (!res.ok) throw new Error('oob_failed');
  return { ok: true };
}
// Username + password after the account email became the real email:
// verify the password against the real email server-side, return a
// custom token. Generic failure, rate-limited by the caller.
export async function loginWithUsernamePassword(email, password, env, deps = {}) {
  const target = String(email || '').trim().toLowerCase();
  if (!target.endsWith('.shoppinglist') || !password) throw new Error('bad_login');
  const store = deps.recoveryStore || firestoreRecoveryStore(env, deps);
  const mapping = await store.get(target).catch(() => null);
  if (!mapping || !isRealEmail(mapping.realEmail)) throw new Error('bad_login');
  const fetchFn = deps.fetch || fetch;
  const res = await fetchFn(
    'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' +
    encodeURIComponent(env.FIREBASE_API_KEY || ''), {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: mapping.realEmail, password,
        returnSecureToken: false }),
    });
  if (!res.ok) throw new Error('bad_login');
  const data = await res.json();
  if (!data.localId || data.localId !== mapping.uid) throw new Error('bad_login');
  const token = await (deps.mintCustomToken || mintCustomToken)(data.localId, env, deps);
  return { token };
}
export async function lookupUidWithRecovery(email, env, deps = {}) {
  const uid = await (deps.lookupUserUid || lookupUserUid)(email, env, deps)
    .catch(() => null);
  if (uid) return uid;
  const store = deps.recoveryStore || firestoreRecoveryStore(env, deps);
  const mapping = await store.get(email).catch(() => null);
  return mapping?.uid || null;
}

export async function handleRequest(request, env, deps = {}) {
  const origin = request.headers.get('origin') || '';
  const allowedOrigins = (env.ALLOWED_ORIGIN || '').split(',').map(x => x.trim()).filter(Boolean);
  const allowedOrigin = allowedOrigins.includes(origin) ? origin : (allowedOrigins[0] || '');
  if (request.method === 'OPTIONS') {
    if (!allowedOrigins.includes(origin)) return json({ error: 'origin' }, 403, 'null');
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': allowedOrigin,
        'access-control-allow-methods': 'POST',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-max-age': '600',
      },
    });
  }
  if (request.method !== 'POST') return json({ error: 'method' }, 405, allowedOrigin);
  if (!allowedOrigins.includes(origin)) return json({ error: 'origin' }, 403, 'null');
  const path = new URL(request.url).pathname;
  const nowMsEarly = deps.nowMs ? deps.nowMs() : Date.now();
  if (path === '/login-code/redeem') {
    let redeemBody;
    try { redeemBody = await request.json(); } catch {
      return json({ error: 'bad_json' }, 400, allowedOrigin);
    }
    const redeemEmail = String(redeemBody.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+$/.test(redeemEmail)) {
      return json({ error: 'bad_email' }, 400, allowedOrigin);
    }
    if ((deps.rateLimited || rateLimited)('redeem:' + redeemEmail, nowMsEarly, 20)) {
      return json({ error: 'rate_limited' }, 429, allowedOrigin);
    }
    try {
      const result = await (deps.redeemLoginCode || redeemLoginCode)(
        redeemEmail, redeemBody.code, env, deps);
      return json(result, 200, allowedOrigin);
    } catch {
      return json({ error: 'bad_code' }, 401, allowedOrigin);
    }
  }


  if (path === '/forgot-password' || path === '/login/password') {
    let pubBody;
    try { pubBody = await request.json(); } catch {
      return json({ error: 'bad_json' }, 400, allowedOrigin);
    }
    const pubEmail = String(pubBody.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+$/.test(pubEmail)) {
      return json({ error: 'bad_email' }, 400, allowedOrigin);
    }
    if ((deps.rateLimited || rateLimited)(path + ':' + pubEmail, nowMsEarly, 10)) {
      return json({ error: 'rate_limited' }, 429, allowedOrigin);
    }
    if (path === '/forgot-password') {
      await (deps.sendForgotPassword || sendForgotPassword)(pubEmail, env, deps)
        .catch(() => {});
      return json({ ok: true }, 200, allowedOrigin);
    }
    try {
      const result = await (deps.loginWithUsernamePassword ||
        loginWithUsernamePassword)(pubEmail, pubBody.password, env, deps);
      return json(result, 200, allowedOrigin);
    } catch {
      return json({ error: 'bad_login' }, 401, allowedOrigin);
    }
  }

  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  let payload;
  try {
    payload = await (deps.verifyIdToken || verifyIdToken)(token, env, deps);
  } catch {
    return json({ error: 'unauthorized' }, 401, allowedOrigin);
  }
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  if ((deps.rateLimited || rateLimited)(payload.sub, nowMs)) {
    return json({ error: 'rate_limited' }, 429, allowedOrigin);
  }
  let body;
  try { body = await request.json(); } catch {
    return json({ error: 'bad_json' }, 400, allowedOrigin);
  }

  if (path === '/recovery-email/register') {
    try {
      const result = await (deps.registerRecoveryEmail || registerRecoveryEmail)(
        payload, body.realEmail, env, deps);
      return json(result, 200, allowedOrigin);
    } catch {
      return json({ error: 'bad_recovery_email' }, 400, allowedOrigin);
    }
  }
  const authorized = await (deps.authorizeManagement || authorizeManagement)(
    payload, token, path, body, env, deps);
  if (!authorized) {
    return json({ error: 'forbidden_not_admin' }, 403, allowedOrigin);
  }
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) {
    return json({ error: 'bad_email' }, 400, allowedOrigin);
  }
  if (path === '/login-code/create') {
    try {
      const result = await (deps.createLoginCode || createLoginCode)(
        email, env, deps, payload.sub);
      return json(result, 200, allowedOrigin);
    } catch (e) {
      const msg = String(e && e.message || '');
      if (msg === 'user_not_found') return json({ error: 'user_not_found' }, 404, allowedOrigin);
      if (msg === 'login_code_not_configured') {
        return json({ error: 'not_configured' }, 503, allowedOrigin);
      }
      return json({ error: 'create_login_code_failed' }, 502, allowedOrigin);
    }
  }
  if (path === '/create-user') {
    try {
      const result = await (deps.createUserAccount || createUserAccount)(email, env, deps);
      return json(result, 200, allowedOrigin);
    } catch {
      return json({ error: 'create_user_failed' }, 502, allowedOrigin);
    }
  }
  try {
    const link = await (deps.generateResetLink || generateResetLink)(email, env, deps);
    // Never log the link. It is a one-time credential.
    return json({ link }, 200, allowedOrigin);
  } catch {
    return json({ error: 'reset_link_failed' }, 502, allowedOrigin);
  }
}

export default {
  fetch(request, env) { return handleRequest(request, env); },
};
