import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMapping, makeBackup, validateBackup, transformLegacyToHousehold, rollbackPlan, sampleBackup } from '../tools/migrate-household.mjs';

const mapping = { 'ehud.pinhas2@gmail.com': 'admin-uid', 'ayala@pinhas.shoppinglist': 'ayala-uid', 'talmor@pinhas.shoppinglist': 'talmor-uid' };

test('parseMapping: JSON and private markdown table', () => {
  assert.deepEqual(parseMapping('{"A@x.com":"u1"}'), { 'a@x.com': 'u1' });
  const md = '| Identifier | User UID |\n|---|---|\n| a@x.com | Email | u9 |';
  assert.deepEqual(parseMapping(md), { 'a@x.com': 'u9' });
});

test('backup validation counts and rejects duplicates', () => {
  const b = sampleBackup();
  assert.equal(validateBackup(b).items, 6);
  const bad = makeBackup({ items: [{ id: 'x', data: {} }, { id: 'x', data: {} }] });
  assert.throws(() => validateBackup(bad), /dup_id/);
});

test('transform preserves IDs, kinds, members, claim, admin', () => {
  const { writes, counts, warnings } = transformLegacyToHousehold(sampleBackup(), mapping, 'ehud.pinhas2@gmail.com');
  assert.deepEqual(counts, { lists: 2, items: 3, purchases: 1, members: 3, activityKeptInBackup: 1 });
  const paths = writes.map(w => w.path);
  for (const p of ['admins/admin-uid', 'households/pinhas', 'householdNames/משפחת פנחס',
    'households/pinhas/members/admin-uid', 'households/pinhas/lists/main',
    'households/pinhas/lists/list2', 'households/pinhas/items/item1',
    'households/pinhas/purchases/pur1']) assert.ok(paths.includes(p), p);
  const item1 = writes.find(w => w.path.endsWith('items/item1'));
  assert.equal(item1.data.createdByUid, 'ayala-uid');
  assert.equal(item1.data.text, 'חלב');
  const pur = writes.find(w => w.path.endsWith('purchases/pur1'));
  assert.equal(pur.data.byUid, 'talmor-uid');
  assert.equal(warnings.length, 1); // unknown creator
  const owner = writes.find(w => w.path.endsWith('members/admin-uid'));
  assert.equal(owner.data.role, 'owner');
});

test('transform is idempotent (same writes twice)', () => {
  const a = transformLegacyToHousehold(sampleBackup(), mapping, 'ehud.pinhas2@gmail.com');
  const b = transformLegacyToHousehold(sampleBackup(), mapping, 'ehud.pinhas2@gmail.com');
  assert.deepEqual(a.writes, b.writes);
});

test('rollback plan keeps legacy counts', () => {
  const plan = rollbackPlan(sampleBackup());
  assert.equal(plan.legacyCounts.items, 6);
  assert.ok(plan.steps.length >= 4);
});
