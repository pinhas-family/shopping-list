// Unit tests for the pure household client helpers (no network, no Firebase).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isLegacyFamily, householdNameKey, normalizeUsername, curListKey,
  pickHousehold, inviteState, pendingInvites, resetLinkErrorMessage,
  parseResetParams,
} from '../household-client.js';

test('legacy fallback only for the original 8, never new-household users', () => {
  assert.equal(isLegacyFamily('ehud.pinhas2@gmail.com'), true);
  assert.equal(isLegacyFamily(' AYALA@pinhas.shoppinglist '), true);
  assert.equal(isLegacyFamily('daughter@pinhas.shoppinglist'), false);
  assert.equal(isLegacyFamily('stranger@example.com'), false);
  assert.equal(isLegacyFamily(''), false);
});

test('household name key normalization and validation', () => {
  assert.equal(householdNameKey('  משפחת   פנחס '), 'משפחת פנחס');
  assert.equal(householdNameKey('New Home'), 'new home');
  assert.throws(() => householdNameKey('   '), /empty_name/);
  assert.throws(() => householdNameKey('a/b'), /bad_name/);
  assert.throws(() => householdNameKey('x'.repeat(61)), /name_too_long/);
});

test('username normalization', () => {
  assert.equal(normalizeUsername(' Daughter@Pinhas.ShoppingList '),
    'daughter@pinhas.shoppinglist');
  assert.equal(normalizeUsername('not-an-email'), null);
  assert.equal(normalizeUsername(''), null);
});

test('curList key is per user and per household', () => {
  assert.equal(curListKey('u1', 'h1'), 'curList:u1:h1');
  assert.notEqual(curListKey('u1', 'h1'), curListKey('u1', 'h2'));
  assert.notEqual(curListKey('u1', 'h1'), curListKey('u2', 'h1'));
  assert.equal(curListKey('u1', null), 'curList:u1:legacy');
});

test('pickHousehold prefers stored active membership, skips inactive', () => {
  const ms = [
    { householdId: 'a', role: 'member', active: true },
    { householdId: 'b', role: 'owner', active: true },
    { householdId: 'c', role: 'member', active: false },
  ];
  assert.equal(pickHousehold(ms, 'b').householdId, 'b');
  assert.equal(pickHousehold(ms, 'c').householdId, 'a');
  assert.equal(pickHousehold(ms, null).householdId, 'a');
  assert.equal(pickHousehold([], 'a'), null);
  assert.equal(pickHousehold([{ householdId: 'c', active: false }], 'c'), null);
});

test('invite state and pending filter', () => {
  const now = 1_000_000;
  assert.equal(inviteState({ status: 'pending', expiresAtMs: now + 1 }, now), 'pending');
  assert.equal(inviteState({ status: 'pending', expiresAtMs: now - 1 }, now), 'expired');
  assert.equal(inviteState({ status: 'accepted' }, now), 'accepted');
  assert.equal(inviteState({ status: 'revoked' }, now), 'revoked');
  const list = [
    { id: '1', status: 'pending', expiresAtMs: now + 5 },
    { id: '2', status: 'pending', expiresAtMs: now - 5 },
    { id: '3', status: 'accepted' },
  ];
  assert.deepEqual(pendingInvites(list, now).map((i) => i.id), ['1']);
});

test('reset link errors degrade gracefully before Worker deployment', () => {
  assert.match(resetLinkErrorMessage(0), /עדיין לא הופעל/);
  assert.match(resetLinkErrorMessage(404), /עדיין לא הופעל/);
  assert.match(resetLinkErrorMessage(403), /הרשאת מנהל/);
  assert.match(resetLinkErrorMessage(429), /יותר מדי/);
});

test('reset params parsing', () => {
  assert.deepEqual(
    parseResetParams('https://x.example/reset.html?mode=resetPassword&oobCode=abc'),
    { mode: 'resetPassword', oobCode: 'abc' });
  assert.equal(parseResetParams('https://x.example/?mode=verifyEmail&oobCode=abc'), null);
  assert.equal(parseResetParams('https://x.example/'), null);
  assert.equal(parseResetParams('not a url'), null);
});

test('admin UI visible only to active admin', async () => {
  const { canSeeAdminUI } = await import('../household-client.js');
  assert.equal(canSeeAdminUI({ active: true }), true);
  assert.equal(canSeeAdminUI({ active: false }), false);
  assert.equal(canSeeAdminUI(null), false);
  assert.equal(canSeeAdminUI(undefined), false);
  assert.equal(canSeeAdminUI({}), false);
});

test('index.html gates admin UI and scopes queries by household', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  // Admin menu hidden by default and only unhidden via canSeeAdminUI gating.
  assert.match(html, /id="pilotMenu" type="button" hidden/);
  assert.match(html, /canSeeAdminUI\(a\.exists\(\) \? a\.data\(\) : null\)/);
  assert.match(html, /\$\("pilotMenu"\)\.hidden = !isAdminUser/);
  assert.match(html, /async function openAdmin\(\)\{\s*\n\s*if \(!isAdminUser\) return;/);
  // Household-scoped collections; no flat items writes outside legacy fallback.
  assert.match(html, /collection\(db, "households", householdId, "items"\)/);
  assert.doesNotMatch(html, /doc\(db, "items"/);
  // No attribution backfill to Ehud on load.
  assert.doesNotMatch(html, /metaBackfilled: true \}\)\.catch/);
});

import { suggestUsername } from '../household-client.js';
test('suggestUsername uses the member own family', () => {
  assert.equal(suggestUsername('Anava', 'Klinger'), 'anava.klinger@shoppinglist');
  assert.equal(suggestUsername('kobi', 'klinger'), 'kobi.klinger@shoppinglist');
  assert.equal(suggestUsername('', 'klinger'), null);
});
test('normalizeUsername accepts first.family@shoppinglist', () => {
  assert.equal(normalizeUsername(' Anava.Klinger@ShoppingList '), 'anava.klinger@shoppinglist');
});
