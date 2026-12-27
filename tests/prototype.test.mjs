// Local isolated tests (node --test). No network, no production access.
// Firestore rules themselves need the emulator (Java) — see report; here we
// test the mirrored access logic, the worker with mocked Admin/Identity
// Toolkit, and static invariants of firestore.rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createStore, addAdmin, addMember, createHousehold,
  canAccessShoppingData, canManageHousehold,
  parseResetParams, validateNewPassword, householdNameKey,
} from '../prototype/household-logic.js';
import { handleRequest, generateResetLink, isAdminPayload }
  from '../worker/reset-link-worker.js';

function fixture() {
  const store = createStore();
  const admin = { uid: 'admin-uid', email: 'ehud.pinhas2@gmail.com', authTime: 2000 };
  const originalMember = { uid: 'orig-uid', email: 'ayala@pinhas.shoppinglist', authTime: 2000 };
  const daughter = { uid: 'daughter-uid', email: 'daughter@pinhas.shoppinglist', authTime: 2000 };
  const husband = { uid: 'husband-uid', email: 'husband@pinhas.shoppinglist', authTime: 2000 };
  addAdmin(store, admin.uid, { minAuthTime: 1000 });
  createHousehold(store, admin, 'pinhas', 'משפחת פנחס');
  createHousehold(store, admin, 'new-home', 'משק בית חדש');
  addMember(store, 'pinhas', admin.uid, 'owner');
  addMember(store, 'pinhas', originalMember.uid);
  addMember(store, 'new-home', daughter.uid, 'owner');
  addMember(store, 'new-home', husband.uid);
  return { store, admin, originalMember, daughter, husband };
}

test('signed-out is denied everywhere', () => {
  const { store } = fixture();
  assert.equal(canAccessShoppingData(store, null, 'pinhas'), false);
  assert.equal(canAccessShoppingData(store, null, 'new-home'), false);
  assert.equal(canManageHousehold(store, null), false);
});

test('original member cannot read new household; new member cannot read original', () => {
  const { store, originalMember, daughter, husband } = fixture();
  assert.equal(canAccessShoppingData(store, originalMember, 'pinhas'), true);
  assert.equal(canAccessShoppingData(store, originalMember, 'new-home'), false);
  assert.equal(canAccessShoppingData(store, daughter, 'new-home'), true);
  assert.equal(canAccessShoppingData(store, husband, 'new-home'), true);
  assert.equal(canAccessShoppingData(store, daughter, 'pinhas'), false);
  assert.equal(canAccessShoppingData(store, husband, 'pinhas'), false);
});

test('admin cannot read new household shopping data, but can manage', () => {
  const { store, admin } = fixture();
  assert.equal(canManageHousehold(store, admin), true);
  assert.equal(canAccessShoppingData(store, admin, 'new-home'), false);
  // Admin IS a member of the original household, so that one is allowed.
  assert.equal(canAccessShoppingData(store, admin, 'pinhas'), true);
});

test('duplicate household name blocked (incl. spacing/case variants)', () => {
  const { store, admin } = fixture();
  assert.throws(() => createHousehold(store, admin, 'x1', 'משפחת פנחס'),
    /duplicate_household_name/);
  assert.throws(() => createHousehold(store, admin, 'x2', '  משפחת   פנחס '),
    /duplicate_household_name/);
  assert.equal(householdNameKey('  Ab  C '), 'ab c');
});

test('non-admin cannot create household; stale admin auth denied', () => {
  const { store, daughter, admin } = fixture();
  assert.throws(() => createHousehold(store, daughter, 'x3', 'אחר'), /not_admin/);
  const stale = { ...admin, authTime: 10 };
  assert.equal(canManageHousehold(store, stale), false);
});

// ---- Worker: reset-link generation with mocked verification + Admin ----
const env = {
  FIREBASE_PROJECT_ID: 'family-shopping-list-78e01',
  ADMIN_EMAILS: 'ehud.pinhas2@gmail.com',
  ALLOWED_ORIGIN: 'https://pinhas-family.github.io',
  CONTINUE_URL: 'https://pinhas-family.github.io/shopping-list/prototype/reset.html',
};
function req(body, headers = {}) {
  return new Request('https://worker.example/reset-link', {
    method: 'POST',
    headers: {
      origin: env.ALLOWED_ORIGIN,
      'content-type': 'application/json',
      authorization: 'Bearer fake-token',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}
const adminDeps = {
  fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }),
  verifyIdToken: async () => ({ sub: 'admin-uid', email: 'ehud.pinhas2@gmail.com', auth_time: 10 }),
  generateResetLink: async (email) =>
    `https://example.test/reset?mode=resetPassword&oobCode=CODE&email=${email}`,
  rateLimited: () => false,
};

test('admin can generate reset link through worker (mocked Admin SDK)', async () => {
  const res = await handleRequest(
    req({ email: 'Daughter@pinhas.shoppinglist' }), env, adminDeps);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.match(data.link, /oobCode=CODE/);
  assert.match(data.link, /daughter@pinhas\.shoppinglist/);
});

test('non-admin cannot generate reset link', async () => {
  const deps = { ...adminDeps,
    verifyIdToken: async () => ({ sub: 'd', email: 'daughter@pinhas.shoppinglist' }) };
  const res = await handleRequest(req({ email: 'x@pinhas.shoppinglist' }), env, deps);
  assert.equal(res.status, 403);
  assert.equal(isAdminPayload({ email: 'daughter@pinhas.shoppinglist' }, env), false);
});

test('bad token, bad origin, bad email, rate limit are rejected', async () => {
  const badToken = { ...adminDeps, verifyIdToken: async () => { throw new Error('x'); } };
  assert.equal((await handleRequest(req({ email: 'a@b.co' }), env, badToken)).status, 401);
  assert.equal((await handleRequest(
    req({ email: 'a@b.co' }, { origin: 'https://evil.example' }), env, adminDeps)).status, 403);
  assert.equal((await handleRequest(req({ email: 'not-an-email' }), env, adminDeps)).status, 400);
  const limited = { ...adminDeps, rateLimited: () => true };
  assert.equal((await handleRequest(req({ email: 'a@b.co' }), env, limited)).status, 429);
});

test('generateResetLink calls Identity Toolkit sendOobCode with returnOobLink', async () => {
  let seen;
  const fetchMock = async (url, opts) => {
    seen = { url, opts, body: JSON.parse(opts.body) };
    return { ok: true, json: async () => ({ oobLink: 'https://example.test/link' }) };
  };
  const link = await generateResetLink('daughter@pinhas.shoppinglist', env,
    { fetch: fetchMock, accessToken: 'mock-oauth-token' });
  assert.equal(link, 'https://example.test/link');
  assert.match(seen.url, /accounts:sendOobCode/);
  assert.equal(seen.body.requestType, 'PASSWORD_RESET');
  assert.equal(seen.body.returnOobLink, true);
  assert.equal(seen.body.email, 'daughter@pinhas.shoppinglist');
  assert.equal(seen.opts.headers.authorization, 'Bearer mock-oauth-token');
});

test('reset landing params + password validation', () => {
  assert.deepEqual(
    parseResetParams('https://x.test/reset.html?mode=resetPassword&oobCode=ABC'),
    { mode: 'resetPassword', oobCode: 'ABC' });
  assert.equal(parseResetParams('https://x.test/reset.html?mode=verifyEmail&oobCode=ABC'), null);
  assert.equal(parseResetParams('https://x.test/reset.html'), null);
  assert.equal(validateNewPassword('short'), 'too_short');
  assert.equal(validateNewPassword('long-enough-password'), null);
});

test('firestore.rules static invariants', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  // Shopping subcollections are member-only, never admin-readable.
  for (const coll of ['lists', 'items', 'purchases']) {
    const block = rules.split(`match /${coll}/`)[1].split('match /')[0];
    assert.match(block, /allow read: if isMember\(hid\)/);
    assert.doesNotMatch(block, /allow read:[^;]*isAdmin\(\)/);
    if (coll !== 'items') assert.doesNotMatch(block, /isAdmin\(\)/);
  }
  // Delete permission: manager deletes all only as a household member.
  const itemsBlock = rules.split('match /items/')[1].split('match /')[0];
  assert.match(itemsBlock, /canDeleteHouseholdItem\(hid\)/);
  assert.match(rules, /function canDeleteHouseholdItem\(hid\) \{\s*return isMember\(hid\) && \(isAdmin\(\) \|\| isOwner\(hid\) \|\| itemCreator\(resource\.data\)\);/);
  // Unique-name claim + default deny + legacy allowlist unchanged size (8).
  assert.match(rules, /match \/householdNames\/\{nameKey\}/);
  assert.match(rules, /existsAfter\(/);
  assert.match(rules, /match \/\{document=\*\*\}/);
  const family = rules.split('function isFamily()')[1].split('}')[0];
  assert.equal((family.match(/@/g) || []).length, 8);
  // No secrets in prototype files.
  for (const f of ['../worker/reset-link-worker.js',
                   '../prototype/admin-prototype.html',
                   '../prototype/reset.html']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /BEGIN PRIVATE KEY|service_account.*private_key\s*:/);
  }
});

import { createUserAccount } from '../worker/reset-link-worker.js';
test('createUserAccount posts random temp password, handles exists', async () => {
  let seen;
  const ok = await createUserAccount('anava.klinger@shoppinglist', env, {
    accessToken: 'tok',
    fetch: async (url, opts) => { seen = { url, body: JSON.parse(opts.body) };
      return { ok: true, status: 200, json: async () => ({ localId: 'uid1' }) }; },
  });
  assert.equal(ok.created, true); assert.equal(ok.uid, 'uid1');
  assert.equal(seen.body.email, 'anava.klinger@shoppinglist');
  assert.ok(seen.body.password.length >= 24);
  const exists = await createUserAccount('anava.klinger@shoppinglist', env, {
    accessToken: 'tok',
    fetch: async () => ({ ok: false, status: 409, json: async () => ({}) }),
  });
  assert.equal(exists.exists, true);
});
