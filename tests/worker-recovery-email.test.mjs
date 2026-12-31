// Optional real recovery email (issue #18): in-memory mapping, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  registerRecoveryEmail, sendForgotPassword, loginWithUsernamePassword,
  lookupUidWithRecovery, isRealEmail, createUserAccount,
} from '../worker/reset-link-worker.js';

const env = { FIREBASE_PROJECT_ID: 'p', FIREBASE_API_KEY: 'key' };
const FAKE = 'talmor@pinhas.shoppinglist';
function store() {
  const map = new Map();
  return { map,
    async get(e) { return map.get(e) || null; },
    async put(e, r) { map.set(e, { ...r }); } };
}

test('register stores mapping only for fake username + real email', async () => {
  const s = store();
  await registerRecoveryEmail({ sub: 'u9', email: FAKE }, 'Talmor@Example.com', env,
    { recoveryStore: s, nowMs: () => 5 });
  assert.deepEqual(s.map.get(FAKE),
    { realEmail: 'talmor@example.com', uid: 'u9', updatedAtMs: 5 });
  await assert.rejects(registerRecoveryEmail(
    { sub: 'u9', email: FAKE }, 'x@y.shoppinglist', env, { recoveryStore: s }));
  await assert.rejects(registerRecoveryEmail(
    { sub: 'u9', email: 'real@example.com' }, 'a@b.com', env, { recoveryStore: s }));
  assert.equal(isRealEmail('a@b.co'), true);
  assert.equal(isRealEmail(FAKE), false);
});

test('forgot sends reset to verified real email; without mapping sends nothing', async () => {
  const s = store(); const sent = [];
  const deps = { recoveryStore: s, sendResetEmail: async (e) => sent.push(e) };
  await sendForgotPassword(FAKE, env, deps);
  assert.deepEqual(sent, []);
  await s.put(FAKE, { realEmail: 'talmor@example.com', uid: 'u9' });
  await sendForgotPassword(FAKE, env, deps);
  assert.deepEqual(sent, ['talmor@example.com']);
});

test('username+password still works after email change; wrong password rejected', async () => {
  const s = store();
  await s.put(FAKE, { realEmail: 'talmor@example.com', uid: 'u9' });
  const deps = { recoveryStore: s,
    mintCustomToken: async (uid) => 'tok-' + uid,
    fetch: async (url, init) => {
      assert.match(url, /signInWithPassword/);
      const body = JSON.parse(init.body);
      assert.equal(body.email, 'talmor@example.com');
      return body.password === 'secret1'
        ? { ok: true, json: async () => ({ localId: 'u9' }) }
        : { ok: false, json: async () => ({}) };
    } };
  assert.deepEqual(await loginWithUsernamePassword(FAKE, 'secret1', env, deps),
    { token: 'tok-u9' });
  await assert.rejects(loginWithUsernamePassword(FAKE, 'wrong', env, deps));
});

test('code lookup falls back to mapping uid after email change', async () => {
  const s = store();
  await s.put(FAKE, { realEmail: 'talmor@example.com', uid: 'u9' });
  assert.equal(await lookupUidWithRecovery(FAKE, env,
    { recoveryStore: s, lookupUserUid: async () => null }), 'u9');
});

test('inviting again after verified email reuses the same uid (#104)', async () => {
  const s = store();
  await s.put(FAKE, { realEmail: 'talmor@example.com', uid: 'u9' });
  let created = false;
  const result = await createUserAccount(FAKE, env, {
    recoveryStore: s,
    lookupUserUid: async () => null, // account email is now the real email
    fetch: async () => { created = true; throw new Error('must not create'); },
  });
  assert.deepEqual(result, { created: false, exists: true, uid: 'u9' });
  assert.equal(created, false);
});
