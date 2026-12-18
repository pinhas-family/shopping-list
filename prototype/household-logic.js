// PROTOTYPE pure logic mirroring firestore.rules decisions, so the access
// model can be unit-tested locally without the Firestore emulator.
// The rules file is the authority in production; keep both in sync.

export function normalizeHouseholdName(name) {
  return String(name || '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function householdNameKey(name) {
  const key = normalizeHouseholdName(name);
  if (!key) throw new Error('empty_name');
  if (key.length > 60) throw new Error('name_too_long');
  if (key.includes('/')) throw new Error('bad_name');
  return key;
}

// Simulated store for tests: households, name claims, members, admins.
export function createStore() {
  return { households: new Map(), nameClaims: new Map(),
           members: new Map(), admins: new Map() };
}
const memberKey = (hid, uid) => `${hid}/${uid}`;

export function addAdmin(store, uid, { active = true, minAuthTime = 0 } = {}) {
  store.admins.set(uid, { active, minAuthTime });
}
export function addMember(store, hid, uid, role = 'member', active = true) {
  store.members.set(memberKey(hid, uid), { role, active });
}

export function isAdmin(store, user) {
  if (!user) return false;
  const a = store.admins.get(user.uid);
  return Boolean(a && a.active && (user.authTime ?? 0) >= a.minAuthTime);
}
export function isMember(store, user, hid) {
  if (!user) return false;
  const h = store.households.get(hid);
  const m = store.members.get(memberKey(hid, user.uid));
  return Boolean(h && h.active && m && m.active);
}

// Admin creates a household; duplicate normalized name is blocked atomically
// (mirrors householdNames/{nameKey} create-in-batch in the rules).
export function createHousehold(store, user, hid, name) {
  if (!isAdmin(store, user)) throw new Error('not_admin');
  const nameKey = householdNameKey(name);
  if (store.nameClaims.has(nameKey)) throw new Error('duplicate_household_name');
  if (store.households.has(hid)) throw new Error('duplicate_household_id');
  store.nameClaims.set(nameKey, hid);
  store.households.set(hid, {
    name: String(name).trim(), nameKey, active: true, createdByUid: user.uid,
  });
  return store.households.get(hid);
}

// Shopping-data access decision (lists/items/purchases): members only.
// Admin without membership is denied — by design.
export function canAccessShoppingData(store, user, hid) {
  return isMember(store, user, hid);
}
export function canManageHousehold(store, user) {
  return isAdmin(store, user);
}

// Parse a Firebase reset link / app reset URL.
export function parseResetParams(urlString) {
  const url = new URL(urlString);
  const mode = url.searchParams.get('mode');
  const oobCode = url.searchParams.get('oobCode');
  if (mode !== 'resetPassword' || !oobCode) return null;
  return { mode, oobCode };
}

export function validateNewPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 12) return 'too_short';
  return null;
}
