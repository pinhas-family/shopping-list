// Migration + backup/restore rehearsal in the Firestore emulator (demo only).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, collection, getDocs, Timestamp } from 'firebase/firestore';
import { sampleBackup, transformLegacyToHousehold, validateBackup } from '../tools/migrate-household.mjs';

let env;
const mapping = { 'ehud.pinhas2@gmail.com': 'admin-uid', 'ayala@pinhas.shoppinglist': 'ayala-uid', 'talmor@pinhas.shoppinglist': 'talmor-uid' };

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-migration-rehearsal',
    firestore: { host: '127.0.0.1', port: 8080 },
  });
});
after(async () => { await env.cleanup(); });

test('restore backup to legacy, migrate, verify counts/IDs/history, rollback data intact', async () => {
  const backup = sampleBackup();
  const counts = validateBackup(backup);
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore({ experimentalForceLongPolling: true });
    // 1) Restore backup into legacy collections (rollback source).
    for (const [col, docs] of Object.entries(backup.collections)) {
      for (const docu of docs) await setDoc(doc(d, col, docu.id), docu.data);
    }
    // 2) Apply migration writes (twice: idempotence in emulator).
    const { writes } = transformLegacyToHousehold(backup, mapping, 'ehud.pinhas2@gmail.com');
    for (let round = 0; round < 2; round++) {
      for (const w of writes) {
        const data = { ...w.data };
        if (typeof data.createdAt === 'string') data.createdAt = Timestamp.fromDate(new Date(data.createdAt));
        await setDoc(doc(d, ...w.path.split('/')), data);
      }
    }
    // 3) Verify household model counts + preserved IDs + history content.
    const lists = await getDocs(collection(d, 'households', 'pinhas', 'lists'));
    const items = await getDocs(collection(d, 'households', 'pinhas', 'items'));
    const purchases = await getDocs(collection(d, 'households', 'pinhas', 'purchases'));
    const members = await getDocs(collection(d, 'households', 'pinhas', 'members'));
    assert.equal(lists.size, 2); assert.equal(items.size, 3);
    assert.equal(purchases.size, 1); assert.equal(members.size, 3);
    const main = await getDoc(doc(d, 'households', 'pinhas', 'lists', 'main'));
    assert.equal(main.data().name, 'הרשימה הראשית');
    const pur = await getDoc(doc(d, 'households', 'pinhas', 'purchases', 'pur1'));
    assert.equal(pur.data().items[0].text, 'ביצים');
    assert.equal(pur.data().byUid, 'talmor-uid');
    const claim = await getDoc(doc(d, 'householdNames', 'משפחת פנחס'));
    assert.equal(claim.data().householdId, 'pinhas');
    // 4) Rollback rehearsal: legacy data still complete and unchanged.
    const legacy = await getDocs(collection(d, 'items'));
    assert.equal(legacy.size, counts.items);
    const legacyMain = await getDoc(doc(d, 'items', 'main'));
    assert.equal(legacyMain.data().kind, 'list');
    const activity = await getDocs(collection(d, 'householdActivity'));
    assert.equal(activity.size, counts.householdActivity);
  });
});
