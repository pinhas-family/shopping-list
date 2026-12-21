// Deployed on Cloudflare Free. Cloudflare Worker (free tier) that lets the
// admin generate a Firebase password-reset LINK from inside the app, for
// non-real email-style usernames. The admin sends the link via WhatsApp;
// the recipient opens the app reset page (prototype/reset.html) and sets a
// new password. No email is sent and no billing/Blaze is needed.
//
// Secrets come ONLY from Worker environment secrets (wrangler secret put):
//   FIREBASE_SERVICE_ACCOUNT_JSON  - service-account JSON (server secret)
//   ADMIN_EMAILS                   - comma-separated admin allowlist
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
           'https://www.googleapis.com/auth/firebase',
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
  if (res.status === 409) return { created: false, exists: true };
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = String(data?.error?.message || '');
    if (msg.includes('EMAIL_EXISTS')) return { created: false, exists: true };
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

  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  let payload;
  try {
    payload = await (deps.verifyIdToken || verifyIdToken)(token, env, deps);
  } catch {
    return json({ error: 'unauthorized' }, 401, allowedOrigin);
  }
  if (!isAdminPayload(payload, env)) {
    return json({ error: 'forbidden_not_admin' }, 403, allowedOrigin);
  }
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  if ((deps.rateLimited || rateLimited)(payload.sub, nowMs)) {
    return json({ error: 'rate_limited' }, 429, allowedOrigin);
  }
  let body;
  try { body = await request.json(); } catch {
    return json({ error: 'bad_json' }, 400, allowedOrigin);
  }
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) {
    return json({ error: 'bad_email' }, 400, allowedOrigin);
  }
  const path = new URL(request.url).pathname;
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
