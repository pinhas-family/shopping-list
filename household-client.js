// Pure client-side household helpers (no Firebase imports, unit-testable).
// The Firestore rules are the security authority; these helpers only decide
// what the UI shows and where it queries.

export const RESET_WORKER_URL =
  'https://shopping-reset-link.ehud-pinhas2.workers.dev';

// Transition fallback: the original household keeps working on the legacy
// flat `items` collection until its data is migrated into households/{id}
// and membership docs exist for its 8 users (email->UID mapping pending).
// New-household members are deliberately NOT in this list.
export const LEGACY_FAMILY_EMAILS = [
  'ehud.pinhas2@gmail.com',
  'mekirlekir@gmail.com',
  'ehud@pinhas.shoppinglist',
  'talmor@pinhas.shoppinglist',
  'betzalel@pinhas.shoppinglist',
  'achiya@pinhas.shoppinglist',
  'ayala@pinhas.shoppinglist',
  'iska@pinhas.shoppinglist',
];

export function isLegacyFamily(email) {
  return LEGACY_FAMILY_EMAILS.includes(String(email || '').trim().toLowerCase());
}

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

// Username for a new-household member: non-real email-style login.
export function normalizeUsername(input) {
  const email = String(input || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null;
  return email;
}

// Current-list preference is per user AND per household, so switching
// households (or users on a shared device) never leaks a list id across.
export function curListKey(uid, householdId) {
  return `curList:${uid || 'anon'}:${householdId || 'legacy'}`;
}

// Memberships discovered via collectionGroup('members') where uid == user.
// Each: { householdId, role, active }. Prefer the stored household when the
// user is still an active member of it; otherwise first active membership.
export function pickHousehold(memberships, storedHouseholdId) {
  const active = (memberships || []).filter((m) => m && m.active && m.householdId);
  if (!active.length) return null;
  return active.find((m) => m.householdId === storedHouseholdId) || active[0];
}

export function inviteState(invite, nowMs) {
  if (!invite) return 'missing';
  if (invite.status === 'accepted') return 'accepted';
  if (invite.status !== 'pending') return 'revoked';
  const exp = invite.expiresAtMs;
  if (typeof exp === 'number' && exp <= nowMs) return 'expired';
  return 'pending';
}

export function pendingInvites(invites, nowMs) {
  return (invites || []).filter((i) => inviteState(i, nowMs) === 'pending');
}

// Map Worker HTTP failures to a Hebrew UI message. The Worker is not
// deployed yet, so network/404 failures must degrade gracefully.
export function resetLinkErrorMessage(status) {
  if (status === 401 || status === 403) {
    return 'אין הרשאת מנהל ליצירת קישור איפוס. התחבר מחדש ונסה שוב.';
  }
  if (status === 400) return 'שם הכניסה אינו תקין.';
  if (status === 429) return 'נוצרו יותר מדי קישורים. נסה שוב בעוד שעה.';
  return 'שרת קישורי האיפוס עדיין לא הופעל. הקישור לא נוצר.';
}

export function parseResetParams(urlString) {
  try {
    const url = new URL(urlString);
    const mode = url.searchParams.get('mode');
    const oobCode = url.searchParams.get('oobCode');
    if (mode !== 'resetPassword' || !oobCode) return null;
    return { mode, oobCode };
  } catch {
    return null;
  }
}

// Admin UI gating: management screens (households/members/invites/reset
// links) are visible ONLY to an active admin. Non-admins never see the
// menu/buttons at all. This is UI gating only; Firestore rules and the
// Worker enforce admin-only server-side regardless.
export function canSeeAdminUI(adminDoc) {
  return Boolean(adminDoc && adminDoc.active === true);
}

// Username format chosen by Ehud: first.family@shoppinglist
// e.g. anava.klinger@shoppinglist — no other family's name.
export function suggestUsername(firstNameEn, familyNameEn) {
  const clean = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  const first = clean(firstNameEn), family = clean(familyNameEn);
  if (!first || !family) return null;
  return `${first}.${family}@shoppinglist`;
}
