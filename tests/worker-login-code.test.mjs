// One-time login code (no password): worker logic with in-memory store.
// No network, no production access.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createLoginCode, redeemLoginCode, handleRequest, mintCustomToken,
  normalizeLoginCode, LOGIN_CODE_MAX_ATTEMPTS,
} from '../worker/reset-link-worker.js';

const env = {
  FIREBASE_PROJECT_ID: 'family-shopping-list-78e01',
  ADMIN_EMAILS: 'ehud.pinhas2@gmail.com,talmor@pinhas.shoppinglist',
  ALLOWED_ORIGIN: 'https://pinhas-shopping-react.pages.dev',
  CONTINUE_URL: 'https://pinhas-shopping.pages.dev/reset.html',
  LOGIN_CODE_PEPPER: 'test-pepper',
};
const ORIGIN = 'https://pinhas-shopping-react.pages.dev';
const EMAIL = 'anava@klinger.shoppinglist';

function memoryStore() {
  const map = new Map();
  return {
    map,
    async get(email) { return map.get(email) || null; },
    async put(email, record) { map.set(email, { ...record }); },
    async patch(email, partial) {
      const cur = map.get(email); if (cur) map.set(email, { ...cur, ...partial });
    },
  };
}

function deps(store, nowMs = 1_000_000) {
  return {
    loginCodeStore: store,
    nowMs: () => nowMs,
    lookupUserUid: async (email) => (email === EMAIL ? 'uid-anava' : null),
    mintCustomToken: async (uid) => 'custom-token-for-' + uid,
    rateLimited: () => false,
  };
}

test('admin creates a code; only a hash is stored; redeem signs in same account', async () => {
  const store = memoryStore();
  const { code, expiresAtMs } = await createLoginCode(EMAIL, env, deps(store), 'admin-uid');
  assert.match(code, /^\d{8}$/);
  assert.ok(expiresAtMs > 1_000_000);
  const record = store.map.get(EMAIL);
  assert.ok(record.codeHash && !record.codeHash.includes(code));
  assert.equal(record.used, false);
  const { token } = await redeemLoginCode(EMAIL, code, env, deps(store));
  assert.equal(token, 'custom-token-for-uid-anava');
});

test('used code is rejected on second use', async () => {
  const store = memoryStore();
  const { code } = await createLoginCode(EMAIL, env, deps(store), 'admin-uid');
  await redeemLoginCode(EMAIL, code, env, deps(store));
  await assert.rejects(redeemLoginCode(EMAIL, code, env, deps(store)), /bad_code/);
});

test('wrong code is rejected and attempts burn the code', async () => {
  const store = memoryStore();
  const { code } = await createLoginCode(EMAIL, env, deps(store), 'admin-uid');
  const wrong = code === '00000000' ? '11111111' : '00000000';
  for (let i = 0; i < LOGIN_CODE_MAX_ATTEMPTS; i++) {
    await assert.rejects(redeemLoginCode(EMAIL, wrong, env, deps(store)), /bad_code/);
  }
  assert.equal(store.map.get(EMAIL).used, true);
  await assert.rejects(redeemLoginCode(EMAIL, code, env, deps(store)), /bad_code/);
});

test('expired code is rejected', async () => {
  const store = memoryStore();
  const { code } = await createLoginCode(EMAIL, env, deps(store, 1_000_000), 'admin-uid');
  const later = 1_000_000 + 49 * 3600_000;
  await assert.rejects(redeemLoginCode(EMAIL, code, env, deps(store, later)), /bad_code/);
});

test('code for unknown account cannot be created; malformed code rejected', async () => {
  const store = memoryStore();
  await assert.rejects(
    createLoginCode('nobody@klinger.shoppinglist', env, deps(store), 'admin-uid'),
    /user_not_found/);
  assert.equal(normalizeLoginCode('1234 5678'), '12345678');
  assert.equal(normalizeLoginCode('123'), null);
  await assert.rejects(redeemLoginCode(EMAIL, 'abc', env, deps(store)), /bad_code/);
});

function req(path, body, headers = {}) {
  return new Request('https://worker.example' + path, {
    method: 'POST',
    headers: { origin: ORIGIN, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

test('only an admin can create a code through the worker', async () => {
  const store = memoryStore();
  const base = deps(store);
  const asAdmin = {
    ...base,
    fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }),
    verifyIdToken: async () => ({ sub: 'admin-uid', email: 'ehud.pinhas2@gmail.com', auth_time: 10 }),
  };
  const ok = await handleRequest(
    req('/login-code/create', { email: EMAIL }, { authorization: 'Bearer x' }), env, asAdmin);
  assert.equal(ok.status, 200);
  assert.match((await ok.json()).code, /^\d{8}$/);

  const asMember = {
    ...base,
    verifyIdToken: async () => ({ sub: 'u9', email: EMAIL }),
  };
  const denied = await handleRequest(
    req('/login-code/create', { email: EMAIL }, { authorization: 'Bearer x' }), env, asMember);
  assert.equal(denied.status, 403);

  const noToken = await handleRequest(
    req('/login-code/create', { email: EMAIL }), env,
    { ...base, verifyIdToken: async () => { throw new Error('bad'); } });
  assert.equal(noToken.status, 401);
});

test('redeem endpoint needs no password and rejects wrong code / foreign origin', async () => {
  const store = memoryStore();
  const { code } = await createLoginCode(EMAIL, env, deps(store), 'admin-uid');
  const ok = await handleRequest(
    req('/login-code/redeem', { email: EMAIL, code }), env, deps(store));
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).token, 'custom-token-for-uid-anava');

  const wrong = await handleRequest(
    req('/login-code/redeem', { email: EMAIL, code: '99999999' }), env, deps(store));
  assert.equal(wrong.status, 401);

  const foreign = await handleRequest(
    req('/login-code/redeem', { email: EMAIL, code }, { origin: 'https://evil.example' }),
    env, deps(store));
  assert.equal(foreign.status, 403);
});

test('custom token is a signed JWT carrying the existing uid', async () => {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify']);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const pem = '-----BEGIN PRIVATE KEY-----\n' +
    Buffer.from(pkcs8).toString('base64').replace(/(.{64})/g, '$1\n') +
    '\n-----END PRIVATE KEY-----\n';
  const tokenEnv = {
    ...env,
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      client_email: 'sa@example.iam.gserviceaccount.com', private_key: pem,
    }),
  };
  const token = await mintCustomToken('uid-anava', tokenEnv, { now: () => 1_700_000_000 });
  const [head, body, sig] = token.split('.');
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
  assert.equal(payload.uid, 'uid-anava');
  assert.equal(payload.iss, 'sa@example.iam.gserviceaccount.com');
  const ok = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5', pair.publicKey,
    Buffer.from(sig, 'base64url'), new TextEncoder().encode(`${head}.${body}`));
  assert.equal(ok, true);
});

// Issue #14: global admin is Ehud only; a household manager (owner)
// manages only their own household. Talmor is a household manager of
// the Pinhas home, not a global admin.
test('household manager mints code only for own household people', async () => {
  const store = memoryStore();
  const fields = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) =>
    [k, typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v }])) });
  const firestoreFetch = async (url) => {
    const ok = (body) => ({ ok: true, status: 200, json: async () => body });
    if (url.includes('/households/home1/members/owner-uid')) {
      return ok(fields({ active: true, role: 'owner' }));
    }
    if (url.includes('/households/home1/members?')) {
      return ok({ documents: [{
        name: 'projects/x/databases/(default)/documents/households/home1/members/uid-anava',
        ...fields({ uid: 'uid-anava', emailLower: EMAIL, active: true }),
      }] });
    }
    if (url.includes('/households/home1/invites?')) return ok({ documents: [] });
    if (url.includes('/documents/admins/uid-anava')) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    return { ok: false, status: 403, json: async () => ({}) };
  };
  const asOwner = {
    ...deps(store),
    accessToken: 'service-token',
    fetch: firestoreFetch,
    verifyIdToken: async () => ({ sub: 'owner-uid', email: 'roey@fridkovski.shoppinglist' }),
  };
  const own = await handleRequest(
    req('/login-code/create', { email: EMAIL, householdId: 'home1' },
      { authorization: 'Bearer x' }), env, asOwner);
  assert.equal(own.status, 200);
  // Same manager, other household: denied before any code is minted.
  const other = await handleRequest(
    req('/login-code/create', { email: EMAIL, householdId: 'home2' },
      { authorization: 'Bearer x' }), env, asOwner);
  assert.equal(other.status, 403);
  // Own household but target is not a member/invitee there: denied.
  const outsider = await handleRequest(
    req('/login-code/create',
      { email: 'stranger@example.com', householdId: 'home1' },
      { authorization: 'Bearer x' }), env, asOwner);
  assert.equal(outsider.status, 403);
  // No householdId at all: denied (not a global admin).
  const noHousehold = await handleRequest(
    req('/login-code/create', { email: EMAIL },
      { authorization: 'Bearer x' }), env, asOwner);
  assert.equal(noHousehold.status, 403);
});

// Issue #101: a household manager must not mint a login code or reset
// link for a global admin in the household (that is signing in as the
// admin). A regular member of the same household still gets help.
test('household manager cannot mint code or reset for a global admin', async () => {
  const store = memoryStore();
  const fields = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) =>
    [k, typeof v === 'boolean' ? { booleanValue: v } :
      typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v }])) });
  const memberDoc = (uid, email) => ({
    name: `projects/x/databases/(default)/documents/households/home1/members/${uid}`,
    ...fields({ uid, emailLower: email, active: true }),
  });
  const firestoreFetch = async (url) => {
    const ok = (body) => ({ ok: true, status: 200, json: async () => body });
    if (url.includes('/households/home1/members/owner-uid')) {
      return ok(fields({ active: true, role: 'owner' }));
    }
    if (url.includes('/households/home1/members?')) {
      return ok({ documents: [
        memberDoc('uid-anava', EMAIL),
        memberDoc('uid-admin', 'ehud.pinhas2@gmail.com'),
        memberDoc('uid-admin2', 'second-admin@example.com'),
      ] });
    }
    if (url.includes('/households/home1/invites?')) {
      return ok({ documents: [fields({
        emailLower: 'invited-admin@example.com', status: 'pending',
        expiresAt: new Date(Date.now() + 86400e3).toISOString(),
      })] });
    }
    if (url.includes('/documents/admins/uid-anava')) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    if (url.includes('/documents/admins/uid-admin') ||
        url.includes('/documents/admins/uid-invited-admin')) {
      return ok(fields({ active: true, minAuthTime: 0 }));
    }
    return { ok: false, status: 403, json: async () => ({}) };
  };
  let resetCalls = 0;
  const asOwner = {
    ...deps(store),
    accessToken: 'service-token',
    fetch: firestoreFetch,
    lookupUserUid: async (email) => ({
      [EMAIL]: 'uid-anava',
      'invited-admin@example.com': 'uid-invited-admin',
    }[email] || null),
    generateResetLink: async () => { resetCalls++; return 'https://example.test/reset'; },
    verifyIdToken: async () => ({ sub: 'owner-uid', email: 'roey@fridkovski.shoppinglist' }),
  };
  const auth = { authorization: 'Bearer <redacted>' };
  // Regular member: still allowed.
  const regular = await handleRequest(
    req('/login-code/create', { email: EMAIL, householdId: 'home1' }, auth),
    env, asOwner);
  assert.equal(regular.status, 200);
  // Global admin member (bootstrap email and registry-only admin): denied.
  for (const email of ['ehud.pinhas2@gmail.com', 'second-admin@example.com']) {
    const code = await handleRequest(
      req('/login-code/create', { email, householdId: 'home1' }, auth), env, asOwner);
    assert.equal(code.status, 403, email);
    const reset = await handleRequest(
      req('/reset-link', { email, householdId: 'home1' }, auth), env, asOwner);
    assert.equal(reset.status, 403, email);
  }
  // Invited global admin (no member doc yet): denied too.
  const invited = await handleRequest(
    req('/login-code/create',
      { email: 'invited-admin@example.com', householdId: 'home1' }, auth),
    env, asOwner);
  assert.equal(invited.status, 403);
  assert.equal(resetCalls, 0);
  assert.equal(store.map.has('ehud.pinhas2@gmail.com'), false);
});

test('talmor is not a global admin; ehud is', async () => {
  const { isAdminPayload } = await import('../worker/reset-link-worker.js');
  const ehudOnly = { ...env, ADMIN_EMAILS: 'ehud.pinhas2@gmail.com' };
  assert.equal(isAdminPayload({ email: 'ehud.pinhas2@gmail.com' }, ehudOnly), true);
  assert.equal(isAdminPayload({ email: 'talmor@pinhas.shoppinglist' }, ehudOnly), false);
});


// Issue #15: admins/{uid} is the live global-admin registry in the
// Worker. Granting works for a new admin; removing stops even an
// ADMIN_EMAILS bootstrap address. Household managers stay scoped.
test('granted global admin works in worker; removed admin does not', async () => {
  const { isGlobalAdmin, authorizeManagement } =
    await import('../worker/reset-link-worker.js');
  const adminDoc = (active) => async () => ({
    ok: true, status: 200,
    json: async () => ({ fields: {
      active: { booleanValue: active },
      minAuthTime: { integerValue: '0' },
    } }),
  });
  const granted = { sub: 'new-admin', email: 'new@example.com', auth_time: 10 };
  assert.equal(await isGlobalAdmin(granted, 'tok', env, { fetch: adminDoc(true) }), true);
  assert.equal(await authorizeManagement(
    granted, 'tok', '/login-code/create',
    { email: EMAIL, householdId: 'any-home' }, env, { fetch: adminDoc(true) }), true);
  const removed = { sub: 'old-admin', email: 'ehud.pinhas2@gmail.com', auth_time: 10 };
  assert.equal(await isGlobalAdmin(removed, 'tok', env, { fetch: adminDoc(false) }), false);
  // No registry doc yet: bootstrap allowlist still applies.
  const notFound = async () => ({ ok: false, status: 404, json: async () => ({}) });
  assert.equal(await isGlobalAdmin(removed, 'tok', env, { fetch: notFound }), true);
  assert.equal(await isGlobalAdmin(
    { sub: 'x', email: 'stranger@example.com', auth_time: 10 },
    'tok', env, { fetch: notFound }), false);
});
