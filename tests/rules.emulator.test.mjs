// REAL Firestore rules tests against the local emulator.
// Run: npm run test:rules  (starts emulator via firebase emulators:exec)
// No production access: project id is a demo-* id, emulator only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, collectionGroup, query, where, getDocs,
  writeBatch, serverTimestamp, Timestamp, deleteField,
} from 'firebase/firestore';

let env;
const ADMIN = { uid: 'admin-uid', email: 'ehud.pinhas2@gmail.com' };
const ORIG = { uid: 'orig-uid', email: 'ayala@pinhas.shoppinglist' };
const DAUGHTER = { uid: 'daughter-uid', email: 'daughter@pinhas.shoppinglist' };
const HUSBAND = { uid: 'husband-uid', email: 'husband@pinhas.shoppinglist' };
const OUTSIDER = { uid: 'outsider-uid', email: 'stranger@example.com' };
const nowSec = () => Math.floor(Date.now() / 1000);

function ctx(u) {
  return u
    ? env.authenticatedContext(u.uid, { email: u.email, auth_time: nowSec() })
    : env.unauthenticatedContext();
}
const db = (u) => ctx(u).firestore({ experimentalForceLongPolling: true });

async function seed() {
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore({ experimentalForceLongPolling: true });
    await setDoc(doc(d, 'admins', ADMIN.uid), { active: true, minAuthTime: 0 });
    for (const [hid, name, nameKey] of [
      ['pinhas', 'משפחת פנחס', 'משפחת פנחס'],
      ['new-home', 'משק בית חדש', 'משק בית חדש'],
    ]) {
      await setDoc(doc(d, 'households', hid), {
        name, nameKey, active: true, createdByUid: ADMIN.uid,
        createdAt: Timestamp.now(),
      });
      await setDoc(doc(d, 'householdNames', nameKey), {
        householdId: hid, createdAt: Timestamp.now(),
      });
      await setDoc(doc(d, 'households', hid, 'lists', 'main'), {
        name: 'רשימה', createdByUid: 'seed', createdAt: Timestamp.now(),
      });
      await setDoc(doc(d, 'households', hid, 'items', 'item1'), {
        text: 'חלב', listId: 'main', createdByUid: 'seed',
        createdAt: Timestamp.now(),
      });
      await setDoc(doc(d, 'households', hid, 'purchases', 'p1'), {
        byUid: 'seed', items: ['חלב'], count: 1, createdAt: Timestamp.now(),
      });
    }
    const member = (hid, u, role = 'member') =>
      setDoc(doc(d, 'households', hid, 'members', u.uid),
        { uid: u.uid, emailLower: u.email, role, active: true });
    await member('pinhas', ADMIN, 'owner');
    await member('pinhas', ORIG);
    await member('new-home', DAUGHTER, 'owner');
    await member('new-home', HUSBAND);
    // Per-user theme/profile fixtures.
    await setDoc(doc(d, 'users', ORIG.uid), {
      displayName: 'איילה', emailLower: ORIG.email,
      themeSettings: {
        preset: 'purple', primary: '#6d3fc0',
        background: '#f6f3fc', textSize: 'large',
      },
      themeUpdatedAt: Timestamp.now(),
    });
    await setDoc(doc(d, 'users', DAUGHTER.uid), {
      displayName: 'ענוה', emailLower: DAUGHTER.email,
    });
    // Delete-permission fixtures (Ehud, 2026-12-25).
    const item = (hid, id, creator, extra = {}) => setDoc(
      doc(d, 'households', hid, 'items', id), {
        text: id, listId: 'main', done: false, deleted: false,
        createdBy: creator.email, createdByUid: creator.uid,
        createdAt: Timestamp.now(), ...extra,
      });
    await item('pinhas', 'orig-own', ORIG);
    await item('pinhas', 'orig-own-hard', ORIG);
    await item('pinhas', 'admin-item', ADMIN);
    await item('pinhas', 'admin-item-hard', ADMIN);
    await item('pinhas', 'admin-done', ADMIN, { done: true });
    await item('pinhas', 'admin-done-clear', ADMIN, { done: true });
    await item('pinhas', 'orig-deleted', ORIG,
      { deleted: true, deletedAt: Date.now(), deletedBy: ORIG.email });
    await item('new-home', 'daughter-item', DAUGHTER);
    await item('new-home', 'husband-item', HUSBAND);
    // Feature-request fixtures (issue #4): one discussion per household.
    for (const [hid, creator] of [['pinhas', ORIG], ['new-home', DAUGHTER]]) {
      await setDoc(doc(d, 'households', hid, 'featureRequests', 'req1'), {
        title: 'חיפוש ברשימה', body: '', status: 'discussion', votes: {},
        createdBy: creator.email, createdByUid: creator.uid,
        createdByName: 'מבקש', createdAt: Timestamp.now(),
      });
      await setDoc(doc(d, 'households', hid, 'featureRequests', 'req1',
        'comments', 'c1'), {
        text: 'רעיון טוב', createdBy: creator.email,
        createdByUid: creator.uid, createdByName: 'מבקש',
        createdAt: Timestamp.now(),
      });
    }
    await setDoc(doc(d, 'items', 'legacy1'), { text: 'לחם' });
    await setDoc(doc(d, 'items', 'legacy-orig'), {
      text: 'גבינה', createdBy: ORIG.email, createdByUid: ORIG.uid,
    });
    await setDoc(doc(d, 'items', 'legacy-admin'), {
      text: 'חלב', createdBy: ADMIN.email, createdByUid: ADMIN.uid,
    });
    // Invites in new-home
    const inv = (id, email, status, expOffsetMs) =>
      setDoc(doc(d, 'households', 'new-home', 'invites', id), {
        emailLower: email, status,
        expiresAt: Timestamp.fromMillis(Date.now() + expOffsetMs),
      });
    await inv('inv-husband2', 'husband2@pinhas.shoppinglist', 'pending', 86400e3);
    await inv('inv-expired', 'expired@pinhas.shoppinglist', 'pending', -1000);
    await inv('inv-revoked', 'revoked@pinhas.shoppinglist', 'revoked', 86400e3);
    // Issue #102: invite role is the only role an invitee may take.
    await setDoc(doc(d, 'households', 'new-home', 'invites', 'inv-member-role'), {
      emailLower: 'member-role@pinhas.shoppinglist', role: 'member',
      status: 'pending', expiresAt: Timestamp.fromMillis(Date.now() + 86400e3),
    });
    await setDoc(doc(d, 'households', 'new-home', 'invites', 'inv-owner-role'), {
      emailLower: 'owner-role@pinhas.shoppinglist', role: 'owner',
      status: 'pending', expiresAt: Timestamp.fromMillis(Date.now() + 86400e3),
    });
  });
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-shopping-list',
    // Rules are loaded by `firebase emulators:exec` from firebase.json
    // (firestore.rules). Loading them again here via the emulator REST
    // endpoint fails in this sandbox (http2 exception), so don't.
    firestore: { host: '127.0.0.1', port: 8080 },
  });
  await seed();
});
after(async () => { await env.cleanup(); });
// NOTE: env.clearFirestore() (emulator REST) fails in this sandbox with
// "http2 exception", so seed once per emulator run instead. Each
// `emulators:exec` run starts from an empty DB; tests use unique ids
// where they mutate state.


const shoppingPaths = () => [
  ['lists', 'main'], ['items', 'item1'], ['purchases', 'p1'],
];

test('signed-out denied everywhere', async () => {
  const d = db(null);
  for (const hid of ['pinhas', 'new-home']) {
    await assertFails(getDoc(doc(d, 'households', hid)));
    for (const [col, id] of shoppingPaths()) {
      await assertFails(getDoc(doc(d, 'households', hid, col, id)));
    }
  }
  await assertFails(getDoc(doc(d, 'items', 'legacy1')));
  await assertFails(setDoc(doc(d, 'items', 'x'), { text: 'x' }));
});

test('original member cannot read/write new household; new member cannot read/write original', async () => {
  for (const [user, own, other] of [
    [ORIG, 'pinhas', 'new-home'],
    [DAUGHTER, 'new-home', 'pinhas'],
    [HUSBAND, 'new-home', 'pinhas'],
  ]) {
    const d = db(user);
    for (const [col, id] of shoppingPaths(own)) {
      await assertSucceeds(getDoc(doc(d, 'households', own, col, id)));
    }
    for (const [col, id] of shoppingPaths(other)) {
      await assertFails(getDoc(doc(d, 'households', other, col, id)));
    }
    await assertFails(setDoc(doc(d, 'households', other, 'items', 'evil'), {
      text: 'x', listId: 'main', createdByUid: user.uid,
      createdAt: Timestamp.now(),
    }));
    await assertFails(deleteDoc(doc(d, 'households', other, 'items', 'item1')));
    await assertFails(getDocs(collection(d, 'households', other, 'items')));
  }
});

test('member can add item in own household', async () => {
  const d = db(DAUGHTER);
  await assertSucceeds(setDoc(doc(d, 'households', 'new-home', 'items', 'i2'), {
    text: 'ביצים', listId: 'main', createdByUid: DAUGHTER.uid,
    createdAt: Timestamp.now(),
  }));
});

test('admin cannot read new household shopping data but can manage', async () => {
  const d = db(ADMIN);
  for (const [col, id] of shoppingPaths('new-home')) {
    await assertFails(getDoc(doc(d, 'households', 'new-home', col, id)));
  }
  await assertFails(getDocs(collection(d, 'households', 'new-home', 'items')));
  // Manage: read household, members, invites; add member; create invite.
  await assertSucceeds(getDoc(doc(d, 'households', 'new-home')));
  await assertSucceeds(getDocs(collection(d, 'households', 'new-home', 'members')));
  await assertSucceeds(setDoc(
    doc(d, 'households', 'new-home', 'members', 'extra-uid'),
    { role: 'member', active: true }));
  await assertSucceeds(setDoc(
    doc(d, 'households', 'new-home', 'invites', 'inv-new'), {
      uid: 'someone-uid', emailLower: 'someone@pinhas.shoppinglist',
      role: 'member', householdName: 'משפחת קלינגר', status: 'pending',
      expiresAt: Timestamp.fromMillis(Date.now() + 86400e3),
      createdAt: serverTimestamp(), createdByUid: ADMIN.uid,
    }));
  // Admin IS a member of original household.
  await assertSucceeds(getDoc(doc(d, 'households', 'pinhas', 'items', 'item1')));
});

test('non-admin cannot create household or manage members', async () => {
  const d = db(OUTSIDER);
  const batch = writeBatch(d);
  batch.set(doc(d, 'householdNames', 'בית זר'), {
    householdId: 'evil-home', createdAt: serverTimestamp(),
  });
  batch.set(doc(d, 'households', 'evil-home'), {
    name: 'בית זר', nameKey: 'בית זר', active: true,
    createdByUid: OUTSIDER.uid, createdAt: serverTimestamp(),
  });
  await assertFails(batch.commit());
  await assertFails(setDoc(
    doc(db(DAUGHTER), 'households', 'pinhas', 'members', DAUGHTER.uid),
    { role: 'member', active: true }));
});

test('admin creates household with unique name; duplicate name blocked', async () => {
  const d = db(ADMIN);
  const create = (hid, name) => {
    const batch = writeBatch(d);
    batch.set(doc(d, 'householdNames', name), {
      householdId: hid, createdAt: serverTimestamp(),
    });
    batch.set(doc(d, 'households', hid), {
      name, nameKey: name, active: true,
      createdByUid: ADMIN.uid, createdAt: serverTimestamp(),
    });
    return batch.commit();
  };
  await assertSucceeds(create('third-home', 'בית שלישי'));
  // Duplicate of existing seeded name:
  await assertFails(create('dup-home', 'משפחת פנחס'));
  // Duplicate of just-created name:
  await assertFails(create('dup-home2', 'בית שלישי'));
});

test('invite accept only by correct account, pending and unexpired', async () => {
  const invitee = { uid: 'husband2-uid', email: 'husband2@pinhas.shoppinglist' };
  const d = db(invitee);
  // Wrong account cannot accept someone else's invite:
  await assertFails(updateDoc(
    doc(db(OUTSIDER), 'households', 'new-home', 'invites', 'inv-husband2'),
    { status: 'accepted', acceptedByUid: OUTSIDER.uid, acceptedAt: Timestamp.now() }));
  await assertFails(setDoc(
    doc(db(OUTSIDER), 'households', 'new-home', 'members', OUTSIDER.uid),
    { role: 'member', active: true, inviteId: 'inv-husband2' }));
  // Correct account: create membership + accept invite.
  await assertSucceeds(setDoc(
    doc(d, 'households', 'new-home', 'members', invitee.uid),
    { role: 'member', active: true, inviteId: 'inv-husband2' }));
  await assertSucceeds(updateDoc(
    doc(d, 'households', 'new-home', 'invites', 'inv-husband2'),
    { status: 'accepted', acceptedByUid: invitee.uid, acceptedAt: Timestamp.now() }));
  // Now a member: can read shopping data.
  await assertSucceeds(getDoc(doc(d, 'households', 'new-home', 'items', 'item1')));
});

// Issue #102: an invitee cannot promote themselves to household
// manager, add extra fields, or claim another identity. The exact
// invited role still works, including an invited manager.
test('invitee cannot take a higher role than the invite', async () => {
  const member = { uid: 'member-role-uid', email: 'member-role@pinhas.shoppinglist' };
  const d = db(member);
  await assertFails(setDoc(
    doc(d, 'households', 'new-home', 'members', member.uid),
    { uid: member.uid, emailLower: member.email, role: 'owner',
      active: true, inviteId: 'inv-member-role' }));
  await assertFails(setDoc(
    doc(d, 'households', 'new-home', 'members', member.uid),
    { uid: member.uid, emailLower: member.email, role: 'member',
      active: true, inviteId: 'inv-member-role', globalAdmin: true }));
  await assertFails(setDoc(
    doc(d, 'households', 'new-home', 'members', member.uid),
    { uid: 'someone-else', emailLower: member.email, role: 'member',
      active: true, inviteId: 'inv-member-role' }));
  await assertSucceeds(setDoc(
    doc(d, 'households', 'new-home', 'members', member.uid),
    { uid: member.uid, emailLower: member.email, role: 'member',
      active: true, inviteId: 'inv-member-role', joinedAt: serverTimestamp() }));

  const owner = { uid: 'owner-role-uid', email: 'owner-role@pinhas.shoppinglist' };
  await assertSucceeds(setDoc(
    doc(db(owner), 'households', 'new-home', 'members', owner.uid),
    { uid: owner.uid, emailLower: owner.email, role: 'owner',
      active: true, inviteId: 'inv-owner-role', joinedAt: serverTimestamp() }));
});

test('expired and revoked invites rejected', async () => {
  for (const [id, email] of [
    ['inv-expired', 'expired@pinhas.shoppinglist'],
    ['inv-revoked', 'revoked@pinhas.shoppinglist'],
  ]) {
    const u = { uid: `${id}-uid`, email };
    const d = db(u);
    await assertFails(setDoc(
      doc(d, 'households', 'new-home', 'members', u.uid),
      { role: 'member', active: true, inviteId: id }));
    await assertFails(updateDoc(
      doc(d, 'households', 'new-home', 'invites', id),
      { status: 'accepted', acceptedByUid: u.uid, acceptedAt: Timestamp.now() }));
  }
});

test('legacy items collection: only isFamily 8', async () => {
  await assertSucceeds(getDoc(doc(db(ORIG), 'items', 'legacy1')));
  await assertSucceeds(getDoc(doc(db(ADMIN), 'items', 'legacy1')));
  await assertSucceeds(setDoc(doc(db(ORIG), 'items', 'legacy2'), { text: 'גבינה' }));
  // New-household members are NOT in isFamily: no legacy access.
  await assertFails(getDoc(doc(db(DAUGHTER), 'items', 'legacy1')));
  await assertFails(getDoc(doc(db(HUSBAND), 'items', 'legacy1')));
  await assertFails(setDoc(doc(db(DAUGHTER), 'items', 'legacy3'), { text: 'x' }));
  await assertFails(getDoc(doc(db(OUTSIDER), 'items', 'legacy1')));
});


test('voice learning: member reads/writes own household only', async () => {
  const ref = (u, hid) => doc(db(u), 'households', hid, 'settings', 'voiceLearning');
  const data = (u, phrases) => ({ phrases, version: 1, updatedByUid: u.uid, updatedAt: serverTimestamp() });
  await assertSucceeds(setDoc(ref(DAUGHTER, 'new-home'), data(DAUGHTER, ['ממרח חרובים'])));
  const snap = await assertSucceeds(getDoc(ref(HUSBAND, 'new-home')));
  assert.deepEqual(snap.data().phrases, ['ממרח חרובים']);
  await assertSucceeds(setDoc(ref(HUSBAND, 'new-home'), data(HUSBAND, ['ממרח חרובים', 'טופו מעושן'])));
  // Other household member, outsider, signed-out: no access.
  await assertFails(getDoc(ref(ORIG, 'new-home')));
  await assertFails(setDoc(ref(ORIG, 'new-home'), data(ORIG, ['רע'])));
  await assertFails(getDoc(ref(OUTSIDER, 'new-home')));
  await assertFails(getDoc(ref(null, 'new-home')));
  // Admin who is NOT a member of new-home: no read, no write.
  await assertFails(getDoc(ref(ADMIN, 'new-home')));
  await assertFails(setDoc(ref(ADMIN, 'new-home'), data(ADMIN, ['רע'])));
  // Admin IS a member of pinhas: allowed there.
  await assertSucceeds(setDoc(ref(ADMIN, 'pinhas'), data(ADMIN, ['ממרח חרובים'])));
});
test('voice learning: invalid shape, over-500, wrong uid, delete blocked', async () => {
  const ref = doc(db(DAUGHTER), 'households', 'new-home', 'settings', 'voiceLearning');
  const base = { phrases: ['א'], version: 1, updatedByUid: DAUGHTER.uid, updatedAt: serverTimestamp() };
  await assertFails(setDoc(ref, { ...base, phrases: Array.from({length: 501}, (_, i) => 'מ' + i) }));
  await assertFails(setDoc(ref, { ...base, extra: true }));
  await assertFails(setDoc(ref, { ...base, version: 2 }));
  await assertFails(setDoc(ref, { ...base, updatedByUid: HUSBAND.uid }));
  await assertFails(setDoc(ref, { ...base, phrases: 'לא מערך' }));
  await assertFails(deleteDoc(ref));
  await assertFails(getDoc(doc(db(DAUGHTER), 'households', 'new-home', 'settings', 'otherDoc')));
});


test('delete permission: own only, manager-member all, non-member blocked', async () => {
  const soft = (u, hid, id) => updateDoc(
    doc(db(u), 'households', hid, 'items', id),
    { deleted: true, deletedAt: Date.now(), deletedBy: u.email });
  // Regular member: another person's open item is blocked, soft and hard.
  await assertFails(soft(ORIG, 'pinhas', 'admin-item'));
  await assertFails(deleteDoc(doc(db(ORIG), 'households', 'pinhas', 'items', 'admin-item-hard')));
  // Regular member: own item deletes, soft and hard.
  await assertSucceeds(soft(ORIG, 'pinhas', 'orig-own'));
  await assertSucceeds(deleteDoc(doc(db(ORIG), 'households', 'pinhas', 'items', 'orig-own-hard')));
  // Manager who IS a member deletes another person's item.
  await assertSucceeds(soft(ADMIN, 'pinhas', 'admin-item'));
  // Manager who is NOT a member of new-home stays blocked (privacy).
  await assertFails(soft(ADMIN, 'new-home', 'daughter-item'));
  await assertFails(deleteDoc(doc(db(ADMIN), 'households', 'new-home', 'items', 'husband-item')));
  // Issue #14: the household manager (DAUGHTER, owner) deletes another
  // member's item in her own household; a regular member still cannot
  // delete someone else's item there.
  await assertFails(soft(HUSBAND, 'new-home', 'daughter-item'));
  await assertSucceeds(soft(DAUGHTER, 'new-home', 'husband-item'));
  // Outsider / signed-out blocked.
  await assertFails(soft(OUTSIDER, 'pinhas', 'admin-item-hard'));
  await assertFails(deleteDoc(doc(db(null), 'households', 'pinhas', 'items', 'admin-item-hard')));
});

test('finish-purchase hard-deletes bought items; clear-bought stays own-only', async () => {
  // Finish-purchase is a household action: a member may hard-delete a
  // bought item added by someone else while moving it to history.
  await assertSucceeds(deleteDoc(
    doc(db(ORIG), 'households', 'pinhas', 'items', 'admin-done')));
  // Clearing bought items is a soft delete and follows delete permission.
  await assertFails(updateDoc(
    doc(db(ORIG), 'households', 'pinhas', 'items', 'admin-done-clear'),
    { deleted: true, deletedAt: Date.now(), deletedBy: ORIG.email }));
  await assertSucceeds(updateDoc(
    doc(db(ADMIN), 'households', 'pinhas', 'items', 'admin-done-clear'),
    { deleted: true, deletedAt: Date.now(), deletedBy: ADMIN.email }));
});

test('restore only by creator, deleter or manager-member', async () => {
  const restore = (u) => updateDoc(
    doc(db(u), 'households', 'pinhas', 'items', 'orig-deleted'),
    { deleted: false, deletedAt: 0 });
  // ADMIN is manager+member here, so use a fresh other-owned deleted item
  // to prove a regular member cannot restore someone else's item.
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore({ experimentalForceLongPolling: true });
    await setDoc(doc(d, 'households', 'pinhas', 'items', 'admin-deleted'), {
      text: 'admin-deleted', listId: 'main', done: false, deleted: true,
      deletedAt: Date.now(), deletedBy: ADMIN.email,
      createdBy: ADMIN.email, createdByUid: ADMIN.uid,
      createdAt: Timestamp.now(),
    });
  });
  await assertFails(updateDoc(
    doc(db(ORIG), 'households', 'pinhas', 'items', 'admin-deleted'),
    { deleted: false, deletedAt: 0 }));
  await assertSucceeds(restore(ORIG));
});

test('legacy delete permission: own only, manager all', async () => {
  await assertFails(updateDoc(doc(db(ORIG), 'items', 'legacy-admin'),
    { deleted: true, deletedAt: Date.now(), deletedBy: ORIG.email }));
  await assertFails(deleteDoc(doc(db(ORIG), 'items', 'legacy-admin')));
  await assertSucceeds(updateDoc(doc(db(ORIG), 'items', 'legacy-orig'),
    { deleted: true, deletedAt: Date.now(), deletedBy: ORIG.email }));
  await assertSucceeds(deleteDoc(doc(db(ADMIN), 'items', 'legacy-admin')));
});

test('deactivated member loses access; inactive household blocked', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore({ experimentalForceLongPolling: true });
    await updateDoc(doc(d, 'households', 'new-home', 'members', HUSBAND.uid),
      { active: false });
  });
  await assertFails(getDoc(
    doc(db(HUSBAND), 'households', 'new-home', 'items', 'item1')));
  await env.withSecurityRulesDisabled(async (c) => {
    await updateDoc(doc(c.firestore({ experimentalForceLongPolling: true }), 'households', 'new-home'),
      { active: false });
  });
  await assertFails(getDoc(
    doc(db(DAUGHTER), 'households', 'new-home', 'items', 'item1')));
});

test('membership and invite discovery only for self', async () => {
  // Daughter discovers exactly her own membership.
  const mine = await assertSucceeds(getDocs(query(
    collectionGroup(db(DAUGHTER), 'members'), where('uid', '==', DAUGHTER.uid))));
  assert.equal(mine.size, 1);
  assert.equal(mine.docs[0].ref.parent.parent.id, 'new-home');
  // Cannot discover someone else's memberships, nor list unconstrained.
  await assertFails(getDocs(query(
    collectionGroup(db(DAUGHTER), 'members'), where('uid', '==', ORIG.uid))));
  await assertFails(getDocs(collectionGroup(db(DAUGHTER), 'members')));
  // Invitee discovers only invites addressed to their own username.
  const invitee = { uid: 'disc-uid', email: 'husband2@pinhas.shoppinglist' };
  const invs = await assertSucceeds(getDocs(query(
    collectionGroup(db(invitee), 'invites'),
    where('emailLower', '==', invitee.email))));
  assert.ok(invs.docs.every((d) => d.data().emailLower === invitee.email));
  await assertFails(getDocs(query(
    collectionGroup(db(OUTSIDER), 'invites'),
    where('emailLower', '==', invitee.email))));
});

test('member changes only own displayName; loginCodes blocked for clients', async () => {
  const d = db(ORIG);
  await assertSucceeds(updateDoc(
    doc(d, 'households', 'pinhas', 'members', ORIG.uid), { displayName: 'איילה' }));
  await assertFails(updateDoc(
    doc(d, 'households', 'pinhas', 'members', ADMIN.uid), { displayName: 'אחר' }));
  await assertFails(updateDoc(
    doc(d, 'households', 'pinhas', 'members', ORIG.uid), { role: 'owner' }));
  // Presence (issue #11): own lastSeenAt only, server time only.
  await assertSucceeds(updateDoc(
    doc(d, 'households', 'pinhas', 'members', ORIG.uid),
    { lastSeenAt: serverTimestamp() }));
  await assertFails(updateDoc(
    doc(d, 'households', 'pinhas', 'members', ADMIN.uid),
    { lastSeenAt: serverTimestamp() }));
  await assertFails(updateDoc(
    doc(d, 'households', 'pinhas', 'members', ORIG.uid),
    { lastSeenAt: Timestamp.fromMillis(Date.now() - 86400e3) }));
  await assertFails(updateDoc(
    doc(db(DAUGHTER), 'households', 'pinhas', 'members', DAUGHTER.uid),
    { lastSeenAt: serverTimestamp() }));
  await assertFails(getDoc(doc(d, 'loginCodes', ORIG.email)));
  await assertFails(setDoc(doc(d, 'loginCodes', ORIG.email), { codeHash: 'x' }));
  const a = db(ADMIN);
  await assertFails(getDoc(doc(a, 'loginCodes', ORIG.email)));
});

test('theme settings: only the same user can read and change them', async () => {
  const theme = {
    preset: 'green', primary: '#147a43',
    background: '#f2f8f3', textSize: 'regular',
  };
  // Own profile/theme: read and update succeed.
  const own = await assertSucceeds(getDoc(doc(db(ORIG), 'users', ORIG.uid)));
  assert.equal(own.data().themeSettings.preset, 'purple');
  await assertSucceeds(setDoc(doc(db(ORIG), 'users', ORIG.uid), {
    themeSettings: theme, themeUpdatedAt: serverTimestamp(),
  }, { merge: true }));
  const updated = await assertSucceeds(getDoc(doc(db(ORIG), 'users', ORIG.uid)));
  assert.deepEqual(updated.data().themeSettings, theme);

  // Another member, an admin, and a signed-out client cannot read/change it.
  for (const other of [DAUGHTER, ADMIN, null]) {
    await assertFails(getDoc(doc(db(other), 'users', ORIG.uid)));
    await assertFails(setDoc(doc(db(other), 'users', ORIG.uid), {
      themeSettings: theme, themeUpdatedAt: serverTimestamp(),
    }, { merge: true }));
  }
  await assertFails(getDocs(collection(db(ORIG), 'users')));
  await assertFails(deleteDoc(doc(db(ORIG), 'users', ORIG.uid)));

  // Creating own profile with a valid theme succeeds; someone else's fails.
  const fresh = { uid: 'theme-fresh-uid', email: 'fresh@example.com' };
  await assertSucceeds(setDoc(doc(db(fresh), 'users', fresh.uid), {
    themeSettings: theme, themeUpdatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(db(ORIG), 'users', fresh.uid), {
    themeSettings: theme, themeUpdatedAt: serverTimestamp(),
  }, { merge: true }));
});

test('theme settings: invalid values blocked, display name update preserved', async () => {
  const invalidThemes = [
    { preset: 'rainbow', primary: '#147a43', background: '#f2f8f3', textSize: 'regular' },
    { preset: 'green', primary: 'green', background: '#f2f8f3', textSize: 'regular' },
    { preset: 'green', primary: '#147a43', background: '#fff', textSize: 'regular' },
    { preset: 'green', primary: '#147a43', background: '#f2f8f3', textSize: 'huge' },
    {
      preset: 'green', primary: '#147a43', background: '#f2f8f3',
      textSize: 'regular', extra: true,
    },
  ];
  for (const themeSettings of invalidThemes) {
    await assertFails(setDoc(doc(db(DAUGHTER), 'users', DAUGHTER.uid), {
      themeSettings, themeUpdatedAt: serverTimestamp(),
    }, { merge: true }));
  }
  await assertFails(setDoc(doc(db(DAUGHTER), 'users', DAUGHTER.uid), {
    themeSettings: {
      preset: 'blue', primary: '#1f6fd0',
      background: '#f3f7fc', textSize: 'regular',
    },
    themeUpdatedAt: Timestamp.fromMillis(Date.now() - 86400e3),
  }, { merge: true }));

  // Updating only the display name keeps the existing theme/timestamp valid.
  await assertSucceeds(updateDoc(doc(db(ORIG), 'users', ORIG.uid), {
    displayName: 'איילה החדשה',
  }));
  const own = await assertSucceeds(getDoc(doc(db(ORIG), 'users', ORIG.uid)));
  assert.equal(own.data().displayName, 'איילה החדשה');
  assert.equal(own.data().themeSettings.preset, 'green');
});
test('feature requests: household-only discussion, comments and votes', async () => {
  const orig = db(ORIG);
  const req = (d, hid) => doc(d, 'households', hid, 'featureRequests', 'req1');
  // Own household: read request + comments, create, comment, vote.
  await assertSucceeds(getDoc(req(orig, 'pinhas')));
  await assertSucceeds(getDocs(collection(orig,
    'households', 'pinhas', 'featureRequests', 'req1', 'comments')));
  await assertSucceeds(setDoc(doc(orig,
    'households', 'pinhas', 'featureRequests', 'req-orig'), {
    title: 'שיתוף בוואטסאפ', body: '', status: 'discussion', votes: {},
    createdBy: ORIG.email, createdByUid: ORIG.uid, createdByName: 'איילה',
    createdAt: serverTimestamp(),
  }));
  await assertSucceeds(setDoc(doc(orig,
    'households', 'pinhas', 'featureRequests', 'req1', 'comments', 'c-orig'), {
    text: 'מסכימה', createdBy: ORIG.email, createdByUid: ORIG.uid,
    createdByName: 'איילה', createdAt: serverTimestamp(),
  }));
  // Vote, change it, remove it.
  await assertSucceeds(updateDoc(req(orig, 'pinhas'),
    { [`votes.${ORIG.uid}`]: 1 }));
  await assertSucceeds(updateDoc(req(orig, 'pinhas'),
    { [`votes.${ORIG.uid}`]: -1 }));
  await assertSucceeds(updateDoc(req(orig, 'pinhas'),
    { [`votes.${ORIG.uid}`]: deleteField() }));
  // Cannot vote for someone else or with an invalid value.
  await assertFails(updateDoc(req(orig, 'pinhas'),
    { [`votes.${ADMIN.uid}`]: 1 }));
  await assertFails(updateDoc(req(orig, 'pinhas'),
    { [`votes.${ORIG.uid}`]: 5 }));
  // Other household: no read, list, create, comment or vote.
  await assertFails(getDoc(req(orig, 'new-home')));
  await assertFails(getDocs(collection(orig,
    'households', 'new-home', 'featureRequests')));
  await assertFails(getDocs(collection(orig,
    'households', 'new-home', 'featureRequests', 'req1', 'comments')));
  await assertFails(updateDoc(req(orig, 'new-home'),
    { [`votes.${ORIG.uid}`]: 1 }));
  await assertFails(setDoc(doc(orig,
    'households', 'new-home', 'featureRequests', 'req1', 'comments', 'evil'), {
    text: 'x', createdBy: ORIG.email, createdByUid: ORIG.uid,
    createdByName: 'איילה', createdAt: serverTimestamp(),
  }));
});

test('feature requests: only a manager-member decides transfer', async () => {
  const decision = (u) => ({
    status: 'approved', decidedByUid: u.uid, decidedAt: serverTimestamp(),
  });
  // Regular member cannot decide, even in their own household.
  await assertFails(updateDoc(
    doc(db(ORIG), 'households', 'pinhas', 'featureRequests', 'req1'),
    decision(ORIG)));
  // Manager who is a member of this household can decide.
  await assertSucceeds(updateDoc(
    doc(db(ADMIN), 'households', 'pinhas', 'featureRequests', 'req1'),
    decision(ADMIN)));
  // Manager who is NOT a member cannot even read the other household's
  // discussion, let alone decide it (privacy unchanged).
  await assertFails(getDoc(
    doc(db(ADMIN), 'households', 'new-home', 'featureRequests', 'req1')));
  await assertFails(updateDoc(
    doc(db(ADMIN), 'households', 'new-home', 'featureRequests', 'req1'),
    decision(ADMIN)));
});

// Issue #14: global admin is Ehud only. A household manager (owner,
// e.g. Talmor / Roey) manages only their own household; a regular
// member manages nothing.
test('household manager manages own household only', async () => {
  // Earlier test deactivated new-home and HUSBAND; restore both.
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore({ experimentalForceLongPolling: true });
    await updateDoc(doc(d, 'households', 'new-home'), { active: true });
    await updateDoc(doc(d, 'households', 'new-home', 'members', HUSBAND.uid),
      { active: true });
  });
  const d = db(DAUGHTER); // owner of new-home, not a global admin
  // Own household: people, invites, invite creation, member role change.
  await assertSucceeds(getDocs(collection(d, 'households', 'new-home', 'members')));
  await assertSucceeds(getDocs(collection(d, 'households', 'new-home', 'invites')));
  await assertSucceeds(setDoc(
    doc(d, 'households', 'new-home', 'invites', 'inv-by-owner'), {
      emailLower: 'newperson@fridkovski.shoppinglist', role: 'member',
      householdName: 'משק בית חדש', status: 'pending',
      expiresAt: Timestamp.fromMillis(Date.now() + 86400e3),
      createdAt: Timestamp.now(), createdByUid: DAUGHTER.uid,
    }));
  // Other household: no management, no household list, no new household.
  await assertFails(getDocs(collection(d, 'households')));
  await assertFails(getDocs(collection(d, 'households', 'pinhas', 'members')));
  await assertFails(getDocs(collection(d, 'households', 'pinhas', 'invites')));
  await assertFails(setDoc(
    doc(d, 'households', 'pinhas', 'invites', 'inv-evil'), {
      emailLower: 'evil@example.com', role: 'owner', status: 'pending',
      expiresAt: Timestamp.fromMillis(Date.now() + 86400e3),
      createdAt: Timestamp.now(), createdByUid: DAUGHTER.uid,
    }));
  const batch = writeBatch(d);
  batch.set(doc(d, 'householdNames', 'בית של מנהל'), {
    householdId: 'owner-home', createdAt: serverTimestamp(),
  });
  batch.set(doc(d, 'households', 'owner-home'), {
    name: 'בית של מנהל', nameKey: 'בית של מנהל', active: true,
    createdByUid: DAUGHTER.uid, createdAt: serverTimestamp(),
  });
  await assertFails(batch.commit());
  // Manager deletes another member's item in own household, and decides
  // a feature request there; neither works in the other household.
  await assertSucceeds(setDoc(
    doc(db(HUSBAND), 'households', 'new-home', 'items', 'husband-item-2'), {
      text: 'חלב', listId: 'main', createdByUid: HUSBAND.uid,
      createdAt: Timestamp.now(),
    }));
  await assertSucceeds(updateDoc(
    doc(d, 'households', 'new-home', 'items', 'husband-item-2'),
    { deleted: true, deletedAt: Date.now(), deletedBy: DAUGHTER.email }));
  await assertSucceeds(updateDoc(
    doc(d, 'households', 'new-home', 'featureRequests', 'req1'),
    { status: 'approved', decidedByUid: DAUGHTER.uid,
      decidedAt: serverTimestamp() }));
  await assertFails(updateDoc(
    doc(d, 'households', 'pinhas', 'featureRequests', 'req1'),
    { status: 'approved', decidedByUid: DAUGHTER.uid,
      decidedAt: serverTimestamp() }));
});

test('regular member cannot manage household or decide requests', async () => {
  const d = db(HUSBAND); // member of new-home
  await assertFails(setDoc(
    doc(d, 'households', 'new-home', 'invites', 'inv-by-member'), {
      emailLower: 'x@example.com', role: 'member', status: 'pending',
      expiresAt: Timestamp.fromMillis(Date.now() + 86400e3),
      createdAt: Timestamp.now(), createdByUid: HUSBAND.uid,
    }));
  await assertFails(updateDoc(
    doc(d, 'households', 'new-home', 'featureRequests', 'req1'),
    { status: 'rejected', decidedByUid: HUSBAND.uid,
      decidedAt: serverTimestamp() }));
  await assertFails(updateDoc(
    doc(d, 'households', 'new-home', 'members', DAUGHTER.uid),
    { role: 'member' }));
});

// Issue #15: permission changes for existing members. A global admin
// changes member/owner anywhere and is the ONLY one who may grant or
// remove global-admin status. A household manager changes member/owner
// only in their own household. Nobody changes their own role here.
test('permission changes: admin vs household manager vs member', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore({ experimentalForceLongPolling: true });
    await updateDoc(doc(d, 'households', 'new-home'), { active: true });
    await updateDoc(doc(d, 'households', 'new-home', 'members', HUSBAND.uid),
      { active: true, role: 'member' });
    await updateDoc(doc(d, 'households', 'new-home', 'members', DAUGHTER.uid),
      { active: true, role: 'owner' });
    await updateDoc(doc(d, 'households', 'pinhas', 'members', ORIG.uid),
      { active: true, role: 'member' });
  });
  const admin = db(ADMIN);
  const manager = db(DAUGHTER); // owner of new-home only
  const member = db(HUSBAND); // regular member of new-home

  // Household manager: member -> owner in own household works.
  await assertSucceeds(updateDoc(
    doc(manager, 'households', 'new-home', 'members', HUSBAND.uid),
    { role: 'owner' }));
  await assertSucceeds(updateDoc(
    doc(manager, 'households', 'new-home', 'members', HUSBAND.uid),
    { role: 'member' }));
  // ...but not in another household, not for themselves, and never
  // global-admin status for anyone (including themselves).
  await assertFails(updateDoc(
    doc(manager, 'households', 'pinhas', 'members', ORIG.uid),
    { role: 'owner' }));
  await assertFails(updateDoc(
    doc(manager, 'households', 'new-home', 'members', DAUGHTER.uid),
    { role: 'member' }));
  await assertFails(setDoc(doc(manager, 'admins', HUSBAND.uid),
    { active: true, minAuthTime: 0 }));
  await assertFails(setDoc(doc(manager, 'admins', DAUGHTER.uid),
    { active: true, minAuthTime: 0 }));
  await assertFails(getDoc(doc(manager, 'admins', ADMIN.uid)));

  // Regular member changes nobody's permission.
  await assertFails(updateDoc(
    doc(member, 'households', 'new-home', 'members', HUSBAND.uid),
    { role: 'owner' }));
  await assertFails(setDoc(doc(member, 'admins', HUSBAND.uid),
    { active: true, minAuthTime: 0 }));

  // Global admin: member/owner in any household, grant and remove
  // global admin, read the registry. Never their own role/admin doc.
  await assertSucceeds(updateDoc(
    doc(admin, 'households', 'new-home', 'members', HUSBAND.uid),
    { role: 'owner' }));
  await assertSucceeds(setDoc(doc(admin, 'admins', HUSBAND.uid),
    { active: true, minAuthTime: 0 }));
  await assertSucceeds(getDoc(doc(admin, 'admins', HUSBAND.uid)));
  await assertSucceeds(updateDoc(doc(admin, 'admins', HUSBAND.uid),
    { active: false }));
  await assertFails(updateDoc(
    doc(admin, 'households', 'pinhas', 'members', ADMIN.uid),
    { role: 'member' }));
  await assertFails(updateDoc(doc(admin, 'admins', ADMIN.uid),
    { active: false }));
  await assertFails(setDoc(doc(admin, 'admins', ORIG.uid),
    { active: true, minAuthTime: 0, extra: 'no' }));

  // Restore fixtures for any later run in the same emulator.
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore({ experimentalForceLongPolling: true });
    await updateDoc(doc(d, 'households', 'new-home', 'members', HUSBAND.uid),
      { role: 'member' });
  });
});

// Issues #104/#105/#106 (code-review bugs).
test('invite by uid works after verified real email changed account email', async () => {
  const verified = { uid: 'verified-uid', email: 'verified@example.com' };
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore({ experimentalForceLongPolling: true });
    await setDoc(doc(d, 'households', 'new-home', 'invites', 'inv-verified'), {
      uid: verified.uid, emailLower: 'verified@new-home.shoppinglist',
      role: 'member', householdName: 'משק בית חדש', status: 'pending',
      expiresAt: Timestamp.fromMillis(Date.now() + 86400e3),
      createdAt: Timestamp.now(), createdByUid: DAUGHTER.uid,
    });
  });
  const d = db(verified);
  const found = await assertSucceeds(getDocs(query(
    collectionGroup(d, 'invites'), where('uid', '==', verified.uid))));
  assert.equal(found.size, 1);
  const batch = writeBatch(d);
  batch.set(doc(d, 'households', 'new-home', 'members', verified.uid), {
    uid: verified.uid, emailLower: verified.email, role: 'member',
    active: true, inviteId: 'inv-verified', joinedAt: serverTimestamp(),
  });
  batch.update(doc(d, 'households', 'new-home', 'invites', 'inv-verified'), {
    status: 'accepted', acceptedByUid: verified.uid,
    acceptedAt: serverTimestamp(),
  });
  await assertSucceeds(batch.commit());
});

test('item update and purchase create are size-bounded', async () => {
  const d = db(HUSBAND);
  await assertSucceeds(setDoc(
    doc(d, 'households', 'new-home', 'items', 'bounded-item'), {
      text: 'חלב', listId: 'main', cat: 'מוצרי חלב', done: false,
      createdBy: HUSBAND.email, createdByUid: HUSBAND.uid,
      createdAt: Timestamp.now(),
    }));
  await assertSucceeds(updateDoc(
    doc(d, 'households', 'new-home', 'items', 'bounded-item'),
    { cat: 'אחר', qty: 2 }));
  await assertFails(updateDoc(
    doc(d, 'households', 'new-home', 'items', 'bounded-item'),
    { cat: 'x'.repeat(500) }));
  await assertFails(updateDoc(
    doc(d, 'households', 'new-home', 'items', 'bounded-item'),
    { blob: 'x'.repeat(5000) }));
  await assertFails(updateDoc(
    doc(d, 'households', 'new-home', 'items', 'bounded-item'),
    { qty: 100000 }));

  const purchase = (over = {}) => ({
    kind: 'purchase', listId: 'main', listName: 'רשימה',
    itemsJson: JSON.stringify([{ id: 'bounded-item', text: 'חלב' }]),
    itemCreators: { 'bounded-item': HUSBAND.uid }, count: 1,
    by: HUSBAND.email, byUid: HUSBAND.uid, text: 'קנייה',
    createdAt: Timestamp.now(), ...over,
  });
  await assertSucceeds(setDoc(
    doc(d, 'households', 'new-home', 'purchases', 'bounded-purchase'),
    purchase()));
  await assertFails(setDoc(
    doc(d, 'households', 'new-home', 'purchases', 'bad-count'),
    purchase({ count: 2 })));
  await assertFails(setDoc(
    doc(d, 'households', 'new-home', 'purchases', 'huge-purchase'),
    purchase({ itemsJson: 'x'.repeat(200001) })));
  await assertFails(setDoc(
    doc(d, 'households', 'new-home', 'purchases', 'array-purchase'),
    purchase({ items: [{ id: 'x', blob: 'x'.repeat(5000) }] })));
});

test('undo purchase restores original creator only with the purchase', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore({ experimentalForceLongPolling: true });
    for (const id of ['undo-purchase', 'undo-purchase-2']) {
      await setDoc(doc(d, 'households', 'new-home', 'purchases', id), {
        kind: 'purchase', listId: 'main', listName: 'רשימה',
        itemsJson: '[]', itemCreators: { 'restored-item': DAUGHTER.uid },
        count: 1, by: HUSBAND.email, byUid: HUSBAND.uid, text: 'קנייה',
        createdAt: Timestamp.now(),
      });
    }
  });
  const d = db(HUSBAND); // canceller is not the original creator
  const restored = (creatorUid, purchaseId) => ({
    text: 'גבינה', listId: 'main', cat: 'מוצרי חלב', done: true,
    createdBy: DAUGHTER.email, createdByUid: creatorUid,
    createdAt: Timestamp.now(), restoredFromPurchaseId: purchaseId,
  });
  // Without deleting the purchase, or with a forged creator: denied.
  await assertFails(setDoc(
    doc(d, 'households', 'new-home', 'items', 'restored-item'),
    restored(DAUGHTER.uid, 'undo-purchase')));
  const forged = writeBatch(d);
  forged.set(doc(d, 'households', 'new-home', 'items', 'restored-item'),
    restored(ORIG.uid, 'undo-purchase'));
  forged.delete(doc(d, 'households', 'new-home', 'purchases', 'undo-purchase'));
  await assertFails(forged.commit());
  // Real undo: original creator restored, purchase deleted together.
  const undo = writeBatch(d);
  undo.set(doc(d, 'households', 'new-home', 'items', 'restored-item'),
    restored(DAUGHTER.uid, 'undo-purchase'));
  undo.delete(doc(d, 'households', 'new-home', 'purchases', 'undo-purchase'));
  await assertSucceeds(undo.commit());
  const item = await assertSucceeds(getDoc(
    doc(db(DAUGHTER), 'households', 'new-home', 'items', 'restored-item')));
  assert.equal(item.data().createdByUid, DAUGHTER.uid);
});
