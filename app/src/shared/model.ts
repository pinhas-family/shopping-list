// Pure helpers for the React build (live data; writes mirror the live app).
// Firestore rules are the security authority; these only shape the UI.

export interface Membership {
  householdId: string
  role?: string
  active?: boolean
}

export interface ShopList {
  id: string
  name?: string
  text?: string
  archived?: boolean
  kind?: string
  createdBy?: string
  createdByUid?: string
  createdAt?: { seconds?: number; toDate?: () => Date } | number
  metaBackfilled?: boolean
}

export interface Purchase {
  id: string
  kind?: string
  listId?: string
  listName?: string
  items?: ShopItem[]
  itemsJson?: string
  itemCreators?: Record<string, string>
  count?: number
  by?: string
  byUid?: string
  createdAt?: { seconds?: number; toDate?: () => Date } | number
}

export interface Invite {
  id: string
  householdId: string
  uid?: string
  householdName?: string
  emailLower?: string
  role?: string
  status?: string
  expiresAtMs?: number
}

export interface ShopItem {
  id: string
  text?: string
  name?: string
  done?: boolean
  deleted?: boolean
  qty?: number
  cat?: string
  listId?: string
  createdBy?: string
  createdByUid?: string
  createdAt?: { seconds?: number; toDate?: () => Date } | number
  doneBy?: string
  deletedAt?: number
  deletedBy?: string
  kind?: string
  due?: string
  // Local only: Firestore doc metadata.hasPendingWrites (not stored).
  pendingSync?: boolean
}

export const CATEGORIES = [
  'מוצרי חלב', 'ירקות ופירות', 'קפואים', 'בשר ודגים', 'לחם ומאפים',
  'מזווה ויבשים', 'משקאות', 'ניקיון', 'טואלטיקה והיגיינה', 'משאלות לב', 'אחר',
]

export const MAIN_LIST = 'main'
export const WISHES_CATEGORY = 'משאלות לב'
// Wishes are a category in the regular list (Ehud, 2026-12-25), not
// a separate list: a graphics card stays in main under 'משאלות לב'.
// Items saved under the earlier name 'משאלות' are shown as the same category.

// Legacy fallback emails, identical to the live app's household-client.js.
// New-household members are deliberately not in this list.
export const LEGACY_FAMILY_EMAILS = [
  'ehud.pinhas2@gmail.com', 'mekirlekir@gmail.com', 'ehud@pinhas.shoppinglist',
  'talmor@pinhas.shoppinglist', 'betzalel@pinhas.shoppinglist',
  'achiya@pinhas.shoppinglist', 'ayala@pinhas.shoppinglist', 'iska@pinhas.shoppinglist',
]

export function isLegacyFamily(email: string | null | undefined): boolean {
  return LEGACY_FAMILY_EMAILS.includes(String(email || '').trim().toLowerCase())
}

export function pickHousehold(
  memberships: Membership[],
  storedHouseholdId: string | null,
): Membership | null {
  const active = (memberships || []).filter((m) => m && m.active && m.householdId)
  if (!active.length) return null
  return active.find((m) => m.householdId === storedHouseholdId) || active[0]
}

export function shortName(email: string | null | undefined): string {
  return String(email || '').split('@')[0]
}

const HEBREW_NAMES: Record<string, string> = {
  ehud: 'אהוד', 'ehud.pinhas2': 'אהוד', talmor: 'טלמור',
  ayala: 'איילה', achiya: 'אחיה', iska: 'יסכה', betzalel: 'בצלאל',
  anava: 'ענוה', kobi: 'קובי',
}

// Who-added in Hebrew where we know the person; never a full username.
export function hebrewName(email: string | null | undefined): string {
  const short = shortName(email).toLowerCase()
  return HEBREW_NAMES[short] || short
}

export function pendingInvites(invites: Invite[], nowMs: number): Invite[] {
  return (invites || []).filter((i) =>
    i && i.status === 'pending' &&
    !(typeof i.expiresAtMs === 'number' && i.expiresAtMs <= nowMs))
}

// Login username is first.family (e.g. talmor.pinhas); the Firebase
// account email stays first@family.shoppinglist. Ehud keeps his real
// email; ehud.pinhas is only an alias for it.
export function resolveLoginEmail(input: string): string | null {
  const v = String(input || '').trim().toLowerCase()
  if (/^[^@\s]+@[^@\s]+$/.test(v)) return v
  if (v === 'ehud.pinhas') return 'ehud.pinhas2@gmail.com'
  const m = v.match(/^([a-z0-9-]+)\.([a-z0-9-]+)$/)
  return m ? `${m[1]}@${m[2]}.shoppinglist` : null
}

export function displayUsername(email: string | null | undefined): string {
  const v = String(email || '').trim().toLowerCase()
  if (v === 'ehud.pinhas2@gmail.com') return 'ehud.pinhas'
  const m = v.match(/^([^@]+)@([^.]+)\.shoppinglist$/)
  return m ? `${m[1]}.${m[2]}` : v
}

export function normalizeUsername(input: string): string | null {
  return resolveLoginEmail(input)
}

export function suggestUsername(firstNameEn: string, familyNameEn: string): string | null {
  const clean = (v: string) => String(v || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '')
  const first = clean(firstNameEn), family = clean(familyNameEn)
  return first && family ? `${first}.${family}` : null
}

export function householdNameKey(name: string): string {
  const key = String(name || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
  if (!key || key.length > 60 || key.includes('/')) throw new Error('bad_name')
  return key
}

export function purchasesForList(purchases: Purchase[], listId: string): Purchase[] {
  return purchases
    .filter((p) => (p.listId || MAIN_LIST) === listId)
    .slice()
    .sort((a, b) => purchaseSeconds(b) - purchaseSeconds(a))
}

export function purchaseSeconds(p: Purchase): number {
  const t = p.createdAt
  if (typeof t === 'number') return t
  return t?.seconds || 0
}

export function resetLinkErrorMessage(status: number): string {
  if (status === 401 || status === 403) return 'אין הרשאה ליצור קישור. התחברו מחדש ונסו שוב.'
  if (status === 400) return 'שם הכניסה אינו תקין.'
  if (status === 429) return 'נוצרו יותר מדי קישורים. נסו שוב בעוד שעה.'
  return 'יצירת הקישור נכשלה. נסו שוב.'
}

export function itemName(item: ShopItem): string {
  return item.text || item.name || ''
}

export function itemQty(item: ShopItem): number {
  return typeof item.qty === 'number' && item.qty > 0 ? item.qty : 1
}

// Delete permission (Ehud, 2026-12-25): each person deletes only an item
// they added; an active manager who is a member of this household deletes
// any item in it. Firestore rules enforce the same boundary. Older items
// without createdByUid fall back to the creator email; an item with no
// identifiable creator is manager-only.
export function canDeleteItem(
  item: ShopItem,
  uid: string | null | undefined,
  email: string | null | undefined,
  isManager: boolean,
): boolean {
  if (isManager) return true
  if (item.createdByUid) return Boolean(uid) && item.createdByUid === uid
  const mine = String(email || '').trim().toLowerCase()
  const creator = String(item.createdBy || '').trim().toLowerCase()
  return Boolean(mine && creator) && mine === creator
}

// Same category guessing as the live app (KW table copied verbatim).
const KW: [string, string[]][] = [
  ["ניקיון","סבון כלים|נוזל כלים|אקונומיקה|מרכך כביסה|אבקת כביסה|כביסה|שקיות אשפה|אשפה|ספוג|מטליות|מטלית|חומר ניקוי|מנקה|נוזל רצפות|סבון רצפות|מנקה חלונות|כלור|סנו|מסיר שומנים|נייר מגבת|נייר סופג|שקיות"],
  ["טואלטיקה והיגיינה","סבון|שמפו|מרכך שיער|משחת שיניים|מברשת שיניים|דאודורנט|נייר טואלט|טישו|מגבונים|תחבושות|טמפונים|חיתולים|קרם|סכיני גילוח|גילוח|צמר גפן|מקלות אוזניים|מי פה|חוט דנטלי|פדים|קוטונטס|לק|תרופה|ויטמין|אקמול|נורופן|פלסטר|קרם הגנה|חומרי רחצה|ג'ל"],
  ["קפואים","קפוא|קפואים|קפואה|קפואות|גלידה|גלידת|שלגון|פופסיקל|בצק עלים|שניצלונים|נאגטס|בוריקס|ג'חנון|מלוואח|קורנטו|פיצה"],
  ["מוצרי חלב","חלב|גבינה|גבינות|קוטג|שמנת|יוגורט|לבן|חמאה|מעדן|מילקי|שוקו|ביצים|ביצה|מוצרלה|פטה|קשקבל|לאבנה|גבינה צהובה|דנונה|אקטימל|אשל|תנובה|מרגרינה|שמנת חמוצה|ריקוטה|פרמזן|גאודה|עמק|בולגרית|מסקרפונה"],
  ["בשר ודגים","עוף|חזה עוף|כרעיים|שניצל|בשר|בקר|טחון|סטייק|אנטריקוט|כבד|נקניק|נקניקיות|המבורגר|קבב|דג|דגים|סלמון|פילה|אמנון|בורי|קציצות|שווארמה|כנפיים|פרגית|הודו|סינטה|צלי|אסאדו|בייקון|פסטרמה|סלמי|שוק|כנפי|לבבות|קורנביף|טונה טרייה|דניס|לברק|נסיכה"],
  ["לחם ומאפים","לחם|פיתה|פיתות|לחמניות|לחמניה|חלה|חלות|בגט|טוסט|עוגה|עוגות|עוגיות|בורקס|רוגלך|קרואסון|מאפה|מאפים|לאפה|טורטייה|פוקאצה|בייגל|מצה|בריוש|דונאט|קרקרים|לחמית|כיכר"],
  ["משקאות","מים|מיץ|קולה|זירו|פפסי|ספרייט|סודה|בירה|יין|וודקה|ויסקי|קפה|תה|נס קפה|שתייה|משקה|משקאות|פחיות|מי עדן|נביעות|תרכיז|קפסולות|אלכוהול|אנרגיה|שוופס|פנטה|פיוז|לימונדה|מים מינרליים|חליטה|עלי תה|שקיות תה|שייק|קפה שחור|נספרסו"],
  ["ירקות ופירות","עגבני|מלפפון|חסה|גזר|בצל|שום|פלפל|תפוח|תפוחי|בננה|בננות|תפוז|לימון|אבוקדו|תות|ענבים|אפרסק|שזיף|אגס|מנגו|אבטיח|מלון|קישוא|חציל|כרוב|כרובית|ברוקולי|תרד|פטרוזיליה|כוסברה|שמיר|נענע|בטטה|תפוד|פטריות|סלרי|צנון|סלק|דלעת|קלמנטינה|אשכולית|רימון|תמר|תאנה|תאנים|דובדבן|אפרסמון|קיווי|אננס|נקטרינה|ירק|ירקות|פירות|פרי|בצלצל|עירית|נבטים|עלים|תירס טרי|פול|אפונה|שעועית ירוקה|גמבה|צ'ילי|ג'ינג'ר|זנגביל|פלפלים|עלי בייבי|רוקט|מנגולד|לוף|קולורבי|שומר|אפרסקים"],
  ["מזווה ויבשים","אורז|פסטה|ספגטי|קטשופ|מיונז|חרדל|טחינה|חומוס|שמן|זית|סוכר|מלח|קמח|עדשים|שעועית|קטניות|קורנפלקס|דגני|דגנים|שוקולד|במבה|ביסלי|חטיף|חטיפים|ביסקוויט|תבלין|תבלינים|פפריקה|כמון|קוסקוס|בורגול|פתיתים|רסק|רוטב|שימורים|תירס|זיתים|חמוצים|ריבה|דבש|נוטלה|שקדים|אגוזים|בוטנים|צימוקים|אבקת אפייה|שמרים|קקאו|גרנולה|קוואקר|שיבולת שועל|אטריות|נודלס|מרק|טונה|סרדינים|חומץ|סילאן|סויה|פיסטוק|קשיו|גרעינים|חלבה|ממרח|קמח תירס|עמילן|וניל|סולת|פרווה|אבקת מרק|קנור|אסם|שטראוס|מלפפון חמוץ|כרוב כבוש|פסק זמן|עוגיות שוקולד"]
].map(([c, w]) => [c, w.split("|")] as [string, string[]]);

export function guessCat(text: string): string {
  const t = (text || "").toLowerCase().replace(/['"״׳`,.()\-]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return "";
  const words = t.split(" ").flatMap(w => [w, /^[הו]/.test(w) && w.length > 3 ? w.slice(1) : null].filter(Boolean) as string[]);
  for (const [cat, list] of KW) {
    for (const k0 of list) {
      const k = k0.replace(/['"״׳]/g, "");
      if (k.includes(" ")) { if (t.includes(k)) return cat; continue; }
      for (const w of words) {
        if (w === k || w === k + "ים" || w === k + "ות" || (k.length >= 5 && w.startsWith(k))) return cat;
      }
    }
  }
  return "";
}

export function itemCategory(item: ShopItem): string {
  if (item.cat === 'משאלות') return WISHES_CATEGORY
  return item.cat && CATEGORIES.includes(item.cat) ? item.cat : (guessCat(itemName(item)) || 'אחר')
}

export function listName(list: ShopList): string {
  return list.name || list.text || 'רשימה'
}

export function visibleLists(lists: ShopList[]): ShopList[] {
  return lists.filter((l) => !l.archived)
}

export function itemsForList(items: ShopItem[], listId: string): ShopItem[] {
  return items.filter(
    (i) => !i.deleted && i.kind !== 'list' && i.kind !== 'purchase' &&
      (i.listId || MAIN_LIST) === listId,
  )
}

export function groupByCategory(items: ShopItem[]): [string, ShopItem[]][] {
  const map = new Map<string, ShopItem[]>()
  for (const item of items) {
    const cat = itemCategory(item)
    const arr = map.get(cat) ?? []
    arr.push(item)
    map.set(cat, arr)
  }
  return CATEGORIES.filter((c) => map.has(c)).map((c) => [c, map.get(c)!])
}

export function authErrorMessage(code: string): string {
  const map: Record<string, string> = {
    'auth/invalid-credential': 'שם כניסה או סיסמה שגויים',
    'auth/wrong-password': 'שם כניסה או סיסמה שגויים',
    'auth/user-not-found': 'שם כניסה או סיסמה שגויים',
    'auth/invalid-email': 'שם הכניסה אינו תקין',
    'auth/too-many-requests': 'יותר מדי ניסיונות, נסו שוב עוד כמה דקות',
    'auth/network-request-failed': 'אין חיבור לאינטרנט',
  }
  return map[code] || 'הכניסה נכשלה, נסו שוב'
}

// Display name: chosen by the user, separate from the login username.
export function cleanDisplayName(input: string): string | null {
  const name = String(input || '').normalize('NFKC').trim().replace(/\s+/g, ' ')
  return name && name.length <= 30 ? name : null
}

export function resolveDisplayName(
  email: string | null | undefined,
  profiles: Record<string, string>,
): string {
  const key = String(email || '').trim().toLowerCase()
  return profiles[key] || hebrewName(email)
}
