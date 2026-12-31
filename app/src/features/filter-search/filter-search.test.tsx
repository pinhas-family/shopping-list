// Wishes category behaviour (Ehud, 2026-12-25): 'משאלות לב' is one of
// the categories in the regular list, not a separate list.
// Mocked Firestore/Auth only — no network and no family data.
import { render, screen, cleanup, fireEvent, within, waitFor, } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'

const h = vi.hoisted(() => ({
  ops: [] as [string, unknown, unknown][],
  counter: 0,
  manager: false,
  items: [] as Record<string, unknown>[],
  members: [] as Record<string, unknown>[],
  otherItems: [] as Record<string, unknown>[],
  otherMembers: [] as Record<string, unknown>[],
  subscriptions: [] as string[],
}))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => {
    cb({ uid: 'u1', email: 'talmor@pinhas.shoppinglist', getIdToken: async () => 'token' })
    return () => {}
  },
  signInWithEmailAndPassword: vi.fn(), signOut: vi.fn(),
  EmailAuthProvider: { credential: vi.fn(() => ({})) },
  reauthenticateWithCredential: vi.fn(async () => {}),
  updatePassword: vi.fn(async () => {}), sendPasswordResetEmail: vi.fn(async () => {}),
  verifyPasswordResetCode: vi.fn(async () => ''), confirmPasswordReset: vi.fn(async () => {}),
  signInWithCustomToken: vi.fn(),
}))
vi.mock('firebase/firestore', () => {
  const snapDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data })
  return {
    collection: (_db: unknown, ...path: string[]) => ({ __col: path.join('/') }),
    collectionGroup: (_db: unknown, name: string) => ({ __col: 'group:' + name }),
    doc: (...args: unknown[]) => {
      const first = args[0] as { __col?: string }
      if (first?.__col) return { __doc: first.__col + '/' + (args[1] ?? 'new' + (++h.counter)) }
      return { __doc: args.slice(1).join('/') }
    },
    query: (col: { __col: string }) => ({ __col: col.__col }),
    orderBy: vi.fn(), where: vi.fn(),
    getDoc: async (ref: { __doc: string }) => {
      if (ref.__doc === 'households/h1') {
        return { exists: () => true, data: () => ({ name: 'משפחת פנחס' }) }
      }
      if (ref.__doc.endsWith('/lists/main')) {
        return { exists: () => true, data: () => ({ name: 'הרשימה הראשית' }) }
      }
      return { exists: () => false, data: () => ({}) }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string }) => {
      if (target.__col === 'group:members') return { docs: [{
        ref: { parent: { parent: { id: 'h1' } } },
        data: () => ({ role: 'member', active: true }),
      }] }
      if (target.__col === 'households/h1/members') {
        return { docs: h.members.map((m, idx) => snapDoc(String(m.uid || idx), m)) }
      }
      if (target.__col === 'households/h2/members') {
        return { docs: h.otherMembers.map((m, idx) => snapDoc(String(m.uid || idx), m)) }
      }
      return { docs: [] }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      h.subscriptions.push(target.__col || target.__doc || '')
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      if (target.__doc?.startsWith('admins/')) {
        cb({ exists: () => h.manager, data: () => ({ active: h.manager }) })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
      } else if (target.__col?.endsWith('/lists')) {
        cb({ docs: [snapDoc('main', { name: 'הרשימה הראשית', createdAt: 1 })] })
      } else if (target.__col?.endsWith('/purchases')) {
        cb({ docs: [] })
      } else if (target.__col === 'households/h1/items') {
        cb({ docs: h.items.map((i) => snapDoc(String(i.id), i)) })
      } else if (target.__col === 'households/h2/items') {
        cb({ docs: h.otherItems.map((i) => snapDoc(String(i.id), i)) })
      }
      return () => {}
    },
    writeBatch: () => ({
      update: (ref: unknown, data: unknown) => h.ops.push(['batch.update', ref, data]),
      set: (ref: unknown, data: unknown) => h.ops.push(['batch.set', ref, data]),
      delete: (ref: unknown) => h.ops.push(['batch.delete', ref, null]),
      commit: async () => {},
    }),
    updateDoc: async (ref: unknown, data: unknown) => { if (!(data && typeof data === 'object' && 'lastSeenAt' in data)) h.ops.push(['updateDoc', ref, data]) },
    setDoc: async (ref: unknown, data: unknown) => { h.ops.push(['setDoc', ref, data]) },
    deleteField: () => '__DELETE__',
    serverTimestamp: () => '__TS__',
    runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<void>) => {
      await fn({
        get: async (ref: { __doc: string }) => {
          const id = ref.__doc.split('/').pop()
          const item = h.items.find((i) => i.id === id)
          return { exists: () => Boolean(item), ref, data: () => item || {} }
        },
        set: (ref: unknown, data: unknown) => h.ops.push(['tx.set', ref, data]),
        delete: (ref: unknown) => h.ops.push(['tx.delete', ref, null]),
      })
    },
  }
})

import App from '../../App'


const baseItems = () => [
  { id: 'gpu', text: 'כרטיס מסך', done: false, cat: 'אחר', listId: 'main',
    createdBy: 'achiya@pinhas.shoppinglist', createdByUid: 'u9', createdAt: 1 },
  { id: 'bike', text: 'אופניים', done: false, cat: 'משאלות', listId: 'main',
    createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 2 },
  { id: 'milk', text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main',
    createdBy: 'ehud@pinhas.shoppinglist', createdByUid: 'u2', createdAt: 3 },
]

async function renderReady() {
  render(<App />)
  await screen.findByText('כרטיס מסך')
}
const rowOf = (name: string) =>
  screen.getByRole('button', { name: `כרטיס פריט ${name}` }).closest('li') as HTMLElement
const updates = () => h.ops.filter((o) => o[0] === 'updateDoc')

describe('קטגוריית משאלות לב', () => {
  beforeEach(() => {
    h.ops.length = 0; h.counter = 0; h.manager = false; h.items = baseItems()
    h.members = [
      { uid: 'u1', emailLower: 'talmor@pinhas.shoppinglist', displayName: 'טלמור', active: true },
      { uid: 'u9', emailLower: 'achiya@pinhas.shoppinglist', displayName: 'אחיה', active: true },
      { uid: 'u2', emailLower: 'ehud.pinhas2@gmail.com', displayName: 'אהוד', active: true },
    ]
    h.otherItems = []; h.otherMembers = []; h.subscriptions = []
    localStorage.clear()
  })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it('אין רשימת משאלות נפרדת, משאלות לב מוסתרות כברירת מחדל וצ׳יפ מדליק אותן בראשית', async () => {
    await renderReady()
    expect(screen.queryByRole('button', { name: /רשימת משאלות|למשאלות|לראשית/ })).toBeNull()
    // Default: wishes hidden, other categories shown, filter not "active".
    expect(screen.queryByText('אופניים')).toBeNull()
    expect(screen.getByText('כרטיס מסך')).toBeTruthy()
    expect(screen.getByText('חלב')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'פילטר' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'פילטר' }))
    const dialog = await screen.findByRole('dialog', { name: 'פילטר' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'משאלות לב' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'הצגת פריטים' }))
    const section = document.querySelector('[data-category="משאלות לב"]')?.closest('section')
    expect(section).toBeTruthy()
    expect(within(section as HTMLElement).getByText('אופניים')).toBeTruthy()
    expect(screen.getByLabelText('בחירת רשימה')).toHaveAttribute('data-value', 'main')
  })

  it('שינוי קטגוריית כרטיס מסך למשאלות לב שומר cat בלי לשנות רשימה', async () => {
    await renderReady()
    expect(within(rowOf('כרטיס מסך')).queryByLabelText('קטגוריה')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'כרטיס פריט כרטיס מסך' }))
    fireEvent.click(await screen.findByLabelText('קטגוריה'))
    fireEvent.click(screen.getByRole('option', { name: 'משאלות לב' }))
    expect(updates()).toContainEqual(['updateDoc',
      { __doc: 'households/h1/items/gpu' }, { cat: 'משאלות לב' }])
  })

  it('אפשר לבחור משאלות לב בהוספה והפריט נוצר בראשית תחת הקטגוריה', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'אפשרויות: קטגוריה ותאריך יעד' }))
    fireEvent.click(screen.getByLabelText('קטגוריה בהוספה'))
    fireEvent.click(screen.getByRole('option', { name: 'משאלות לב' }))
    const input = screen.getByLabelText('פריטים לקנייה, אפשר בלי פסיקים')
    fireEvent.change(input, { target: { value: 'לחם' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    await waitFor(() => expect(h.ops.some(([op]) => op === 'batch.set')).toBe(true))
    const created = h.ops.filter(([op]) => op === 'batch.set')
      .map(([, , d]) => d as Record<string, unknown>)
    expect(created).toContainEqual(expect.objectContaining(
      { text: 'לחם', cat: 'משאלות לב', listId: 'main' }))
  })

  it('פילטר צ׳יפים: משאלות לב כבויות כברירת מחדל, צ׳יפ מדליק, בחירה מרובה ונקה', async () => {
    await renderReady()
    expect(screen.queryByText('אופניים')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'פילטר' }))
    let dialog = screen.getByRole('dialog', { name: 'פילטר' })
    expect(within(dialog).queryByRole('switch')).toBeNull()
    expect(within(dialog).getByText(/משאלות לב כבויות כברירת מחדל/)).toBeTruthy()
    const categories = within(dialog).getByRole('group', { name: 'קטגוריות' })
    const wishes = within(categories).getByRole('button', { name: 'משאלות לב' })
    const dairy = within(categories).getByRole('button', { name: /מוצרי חלב/ })
    const other = within(categories).getByRole('button', { name: /אחר/ })
    expect(wishes).toHaveClass('filter-chip')
    expect(wishes).toHaveAttribute('aria-pressed', 'false')
    expect(wishes).not.toHaveClass('on')
    expect(dairy).toHaveAttribute('aria-pressed', 'true')
    expect(dairy).toHaveClass('on')
    expect(other).toHaveAttribute('aria-pressed', 'true')

    // Turn wishes on and the other two present categories off: only wishes.
    fireEvent.click(wishes)
    fireEvent.click(dairy)
    fireEvent.click(other)
    expect(wishes).toHaveAttribute('aria-pressed', 'true')
    expect(wishes).toHaveClass('on')
    fireEvent.click(within(dialog).getByRole('button', { name: 'הצגת פריטים' }))
    expect(screen.getByText('אופניים')).toBeTruthy()
    expect(screen.queryByText('חלב')).toBeNull()
    expect(screen.queryByText('כרטיס מסך')).toBeNull()
    expect(screen.getByRole('button', { name: 'פילטר פעיל' })).toBeTruthy()

    // Turning dairy back on leaves wishes on: two categories together.
    fireEvent.click(screen.getByRole('button', { name: 'פילטר פעיל' }))
    dialog = screen.getByRole('dialog', { name: 'פילטר' })
    fireEvent.click(within(dialog).getByRole('button', { name: /מוצרי חלב/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'הצגת פריטים' }))
    expect(screen.getByText('אופניים')).toBeTruthy()
    expect(screen.getByText('חלב')).toBeTruthy()
    expect(screen.queryByText('כרטיס מסך')).toBeNull()

    // Person chips combine; clear returns to default (wishes hidden).
    fireEvent.click(screen.getByRole('button', { name: 'פילטר פעיל' }))
    dialog = screen.getByRole('dialog', { name: 'פילטר' })
    const people = within(dialog).getByRole('group', { name: 'לפי מי הוסיף' })
    const achiya = within(people).getByRole('button', { name: /אחיה/ })
    const ehud = within(people).getByRole('button', { name: /אהוד/ })
    expect(achiya).toHaveClass('filter-chip')
    fireEvent.click(achiya)
    fireEvent.click(ehud)
    expect(achiya).toHaveAttribute('aria-pressed', 'true')
    expect(ehud).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(dialog).getByRole('button', { name: 'נקה פילטר' }))
    expect(within(dialog).getByRole('button', { name: 'משאלות לב' }))
      .toHaveAttribute('aria-pressed', 'false')
    expect(within(dialog).getByRole('button', { name: /מוצרי חלב/ }))
      .toHaveAttribute('aria-pressed', 'true')
    expect(achiya).toHaveAttribute('aria-pressed', 'false')
    expect(ehud).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(within(dialog).getByRole('button', { name: 'הצגת פריטים' }))
    expect(screen.getByText('כרטיס מסך')).toBeTruthy()
    expect(screen.queryByText('אופניים')).toBeNull()
    expect(screen.getByText('חלב')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'פילטר' })).toBeTruthy()
  })

  it('צ׳יפי אנשים יחד מסננים כמה אנשים וכיבוי אחד משאיר את השני', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'פילטר' }))
    let dialog = screen.getByRole('dialog', { name: 'פילטר' })
    expect(within(dialog).getByText('(אפשר לבחור כמה)')).toBeTruthy()
    const people = within(dialog).getByRole('group', { name: 'לפי מי הוסיף' })
    fireEvent.click(within(people).getByRole('button', { name: /אחיה/ }))
    fireEvent.click(within(people).getByRole('button', { name: /אהוד/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'הצגת פריטים' }))
    expect(screen.getByText('כרטיס מסך')).toBeTruthy()
    expect(screen.getByText('חלב')).toBeTruthy()
    expect(screen.queryByText('אופניים')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'פילטר פעיל' }))
    dialog = screen.getByRole('dialog', { name: 'פילטר' })
    fireEvent.click(within(dialog).getByRole('button', { name: /אחיה/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'הצגת פריטים' }))
    expect(screen.queryByText('כרטיס מסך')).toBeNull()
    expect(screen.getByText('חלב')).toBeTruthy()
  })

  it('פילטר מי הוסיף מאחד כפילויות חשבון ישן לאדם אחד', async () => {
    h.members = [
      { emailLower: 'ehud.pinhas2@gmail.com', displayName: 'אהוד', active: true },
      { emailLower: 'talmor@pinhas.shoppinglist', displayName: 'טלמור', active: true },
      { emailLower: 'ehud.other@other.shoppinglist', displayName: 'אהוד', active: true },
    ]
    h.items = [
      { id: 'ehud-new', text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main',
        createdBy: 'ehud.pinhas2@gmail.com', createdByUid: 'ehud-current', createdAt: 1 },
      { id: 'ehud-old', text: 'לחם', done: false, cat: 'לחם ומאפים', listId: 'main',
        createdBy: 'ehud@pinhas.shoppinglist', createdByUid: 'ehud-old-account', createdAt: 2 },
      { id: 'ehud-no-uid', text: 'ביצים', done: false, cat: 'מוצרי חלב', listId: 'main',
        createdBy: 'ehud.pinhas', createdAt: 3 },
      { id: 'talmor-new', text: 'גבינה', done: false, cat: 'מוצרי חלב', listId: 'main',
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'talmor-current', createdAt: 4 },
      { id: 'talmor-old', text: 'יוגורט', done: false, cat: 'מוצרי חלב', listId: 'main',
        createdBy: 'talmor.pinhas', createdAt: 5 },
      { id: 'ehud-other', text: 'קפה', done: false, cat: 'משקאות', listId: 'main',
        createdBy: 'ehud.other@other.shoppinglist', createdByUid: 'ehud-other', createdAt: 6 },
    ]
    render(<App />)
    await screen.findByText('חלב')
    fireEvent.click(screen.getByRole('button', { name: 'פילטר' }))
    const dialog = screen.getByRole('dialog', { name: 'פילטר' })
    // True duplicates merged; a different Ehud stays separate. Hebrew
    // name only on the chip: the small username stays just for the two
    // Ehuds who share a name in this household, not for Talmor.
    expect(within(dialog).getAllByRole('button', { name: /אהוד/ })).toHaveLength(2)
    expect(within(dialog).getByRole('button', { name: /אהוד.*ehud\.pinhas/ })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: /אהוד.*ehud\.other/ })).toBeTruthy()
    expect(within(dialog).getAllByRole('button', { name: /טלמור/ })).toHaveLength(1)
    expect(within(dialog).getByRole('button', { name: 'טלמור' })).toBeTruthy()
    expect(within(dialog).queryByText('talmor.pinhas')).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: /אהוד.*ehud\.pinhas/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'הצגת פריטים' }))
    expect(screen.getByText('חלב')).toBeTruthy()
    expect(screen.getByText('לחם')).toBeTruthy()
    expect(screen.getByText('ביצים')).toBeTruthy()
    expect(screen.queryByText('גבינה')).toBeNull()
    expect(screen.queryByText('יוגורט')).toBeNull()
    expect(screen.queryByText('קפה')).toBeNull()
  })

  it('פרטיות פילטר: אנשים וקטגוריות רק ממשק הבית שלי, בלי משק אחר', async () => {
    h.members = [
      ...h.members,
      { uid: 'inactive', emailLower: 'ayala@pinhas.shoppinglist', displayName: 'איילה', active: false },
    ]
    h.items = [
      ...baseItems(),
      { id: 'apples', text: 'תפוחים', done: false, cat: 'ירקות ופירות', listId: 'main',
        createdBy: 'ayala@pinhas.shoppinglist', createdByUid: 'inactive', createdAt: 4 },
    ]
    // Another household exists in the mocked backend. The app must not
    // query it, and none of its people/categories may reach the filter.
    h.otherMembers = [
      { uid: 'other1', emailLower: 'anava@klinger.shoppinglist', displayName: 'ענוה', active: true },
      { uid: 'other2', emailLower: 'kobi@klinger.shoppinglist', displayName: 'קובי', active: true },
    ]
    h.otherItems = [
      { id: 'secret', text: 'פריט סודי', done: false, cat: 'קפואים', listId: 'main',
        createdBy: 'anava@klinger.shoppinglist', createdByUid: 'other1', createdAt: 1 },
    ]
    await renderReady()
    expect(screen.queryByText('פריט סודי')).toBeNull()
    expect(h.subscriptions).toContain('households/h1/items')
    expect(h.subscriptions.some((path) => path.startsWith('households/h2'))).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'פילטר' }))
    const dialog = screen.getByRole('dialog', { name: 'פילטר' })
    const categories = within(dialog).getByRole('group', { name: 'קטגוריות' })
    expect(within(categories).getByRole('button', { name: /מוצרי חלב/ })).toBeTruthy()
    expect(within(categories).getByRole('button', { name: /ירקות ופירות/ })).toBeTruthy()
    expect(within(categories).getByRole('button', { name: 'משאלות לב' })).toBeTruthy()
    expect(within(categories).queryByRole('button', { name: /קפואים/ })).toBeNull()
    expect(within(categories).queryByRole('button', { name: /בשר ודגים/ })).toBeNull()

    const people = within(dialog).getByRole('group', { name: 'לפי מי הוסיף' })
    expect(within(people).getByRole('button', { name: /אחיה/ })).toBeTruthy()
    expect(within(people).getByRole('button', { name: /אהוד/ })).toBeTruthy()
    expect(within(people).getByRole('button', { name: /טלמור/ })).toBeTruthy()
    expect(within(people).queryByRole('button', { name: /ענוה|קובי|איילה/ })).toBeNull()

    fireEvent.click(within(people).getByRole('button', { name: /אחיה/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'הצגת פריטים' }))
    expect(screen.getByText('כרטיס מסך')).toBeTruthy()
    expect(screen.queryByText('חלב')).toBeNull()
    expect(screen.queryByText('תפוחים')).toBeNull()
    expect(screen.queryByText('פריט סודי')).toBeNull()
  })

  it('מיון בחלון הפילטר: רגיל מול לפי תאריך יעד, ולא בתפריט פעולות נוספות', async () => {
    h.items = [
      { id: 'cheese', text: 'גבינה', done: false, cat: 'מוצרי חלב', listId: 'main',
        due: '2027-01-10', createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 1 },
      { id: 'milk', text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main',
        due: '2026-12-27', createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 2 },
      { id: 'yogurt', text: 'יוגורט', done: false, cat: 'מוצרי חלב', listId: 'main',
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 3 },
    ]
    render(<App />)
    await screen.findByText('חלב')
    const order = () => screen.getAllByRole('button', { name: /^כרטיס פריט / })
      .map((b) => b.getAttribute('aria-label')?.replace('כרטיס פריט ', ''))
    // Default stays as before the move: by due date, urgent first, no-date last.
    expect(order()).toEqual(['חלב', 'גבינה', 'יוגורט'])

    const details = document.querySelector('details.shop-actions') as HTMLDetailsElement
    fireEvent.click(details.querySelector('summary')!)
    expect(within(details).queryByRole('button', { name: /מיון/ })).toBeNull()
    fireEvent.click(details.querySelector('summary')!)

    fireEvent.click(screen.getByRole('button', { name: 'פילטר' }))
    let dialog = screen.getByRole('dialog', { name: 'פילטר' })
    const sort = within(dialog).getByRole('group', { name: 'מיון' })
    expect(within(sort).getByRole('button', { name: 'רגיל' }))
      .toHaveAttribute('aria-pressed', 'false')
    expect(within(sort).getByRole('button', { name: /לפי תאריך יעד/ }))
      .toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(sort).getByRole('button', { name: 'רגיל' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'הצגת פריטים' }))
    expect(order()).toEqual(['גבינה', 'חלב', 'יוגורט'])
    expect(screen.getByRole('button', { name: 'פילטר פעיל' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'פילטר פעיל' }))
    dialog = screen.getByRole('dialog', { name: 'פילטר' })
    fireEvent.click(within(dialog).getByRole('button', { name: /לפי תאריך יעד/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'הצגת פריטים' }))
    expect(order()).toEqual(['חלב', 'גבינה', 'יוגורט'])
    expect(screen.getByRole('button', { name: 'פילטר' })).toBeTruthy()
  })
  it('חיפוש ליד פילטר: פותח תיבה, מסנן רשימה נוכחית בלבד, ניקוי מחזיר', async () => {
    h.items = [
      ...baseItems(),
      { id: 'cheese', text: 'גבינה לבנה', done: false, cat: 'מוצרי חלב', listId: 'main',
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 4 },
      { id: 'other-list-milk', text: 'חלב סויה', done: false, cat: 'מוצרי חלב', listId: 'other',
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 5 },
    ]
    h.otherItems = [
      { id: 'secret-milk', text: 'חלב סודי', done: false, cat: 'מוצרי חלב', listId: 'main',
        createdBy: 'anava@klinger.shoppinglist', createdByUid: 'other1', createdAt: 1 },
    ]
    await renderReady()
    expect(screen.queryByLabelText('חיפוש ברשימה')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'חיפוש' }))
    const box = screen.getByLabelText('חיפוש ברשימה')
    fireEvent.change(box, { target: { value: 'חל' } })
    expect(screen.getByText('חלב')).toBeTruthy()
    expect(screen.queryByText('גבינה לבנה')).toBeNull()
    expect(screen.queryByText('כרטיס מסך')).toBeNull()
    expect(screen.queryByText('חלב סויה')).toBeNull()
    expect(screen.queryByText('חלב סודי')).toBeNull()
    expect(h.subscriptions.some((path) => path.startsWith('households/h2'))).toBe(false)
    fireEvent.change(box, { target: { value: 'אין כזה' } })
    expect(screen.getByText('לא נמצאו פריטים בחיפוש.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'נקה חיפוש' }))
    expect((screen.getByLabelText('חיפוש ברשימה') as HTMLInputElement).value).toBe('')
    expect(screen.getByText('חלב')).toBeTruthy()
    expect(screen.getByText('גבינה לבנה')).toBeTruthy()
  })

})
