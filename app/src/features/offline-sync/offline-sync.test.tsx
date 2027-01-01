// Offline behaviour (Ehud, 2026-12-25): work without connection, sync later.
// Mocked Firestore/Auth only; commit can hang like a real offline write.
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'

const h = vi.hoisted(() => ({ ops: [] as [string, unknown, unknown][], counter: 0, holdCommit: false, itemCb: null as null | ((s: unknown) => void), snapshotOptions: [] as [string, unknown][] }))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => {
    cb({ uid: 'u1', email: 'ehud.pinhas2@gmail.com', getIdToken: async () => 'token' })
    return () => {}
  },
  signInWithEmailAndPassword: vi.fn(), signOut: vi.fn(),
  EmailAuthProvider: { credential: vi.fn(() => ({})) },
  reauthenticateWithCredential: vi.fn(async () => {}),
  updatePassword: vi.fn(async () => {}), sendPasswordResetEmail: vi.fn(async () => {}),
  verifyPasswordResetCode: vi.fn(async () => ''), confirmPasswordReset: vi.fn(async () => {}),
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
      if (ref.__doc === 'admins/u1') return { exists: () => true, data: () => ({ active: true }) }
      if (ref.__doc === 'households/h1') return { exists: () => true, data: () => ({ name: 'משפחת פנחס' }) }
      if (ref.__doc.endsWith('/lists/main')) return { exists: () => true, data: () => ({ name: 'הרשימה הראשית' }) }
      return { exists: () => false, data: () => ({}) }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string }) => {
      const col = target.__col
      if (col === 'group:members') return { docs: [{
        ref: { parent: { parent: { id: 'h1' } } },
        data: () => ({ role: 'owner', active: true }),
      }] }
      if (col === 'group:invites') return { docs: [{
        id: 'inv1', ref: { parent: { parent: { id: 'h2' } } },
        data: () => ({ status: 'pending', householdName: 'משפחת בדיקה', role: 'member',
          emailLower: 'ehud.pinhas2@gmail.com' }),
      }] }
      if (col === 'households') return { docs: [
        snapDoc('h1', { name: 'משפחת פנחס', active: true }),
        snapDoc('h2', { name: 'משפחת בדיקה', active: true }),
      ] }
      if (col.endsWith('/members')) return { docs: [
        snapDoc('u9', { emailLower: 'talmor@pinhas.shoppinglist', active: true }),
      ] }
      if (col.endsWith('/invites')) return { docs: [
        snapDoc('inv9', { emailLower: 'anava@klinger.shoppinglist', status: 'pending' }),
      ] }
      return { docs: [] }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      h.snapshotOptions.push([target.__col || target.__doc || '', args.find((a) => a && typeof a === 'object')])
      if (target.__doc?.startsWith('admins/')) {
        const mgr = true && target.__doc === 'admins/u1'
        cb({ exists: () => mgr, data: () => ({ active: mgr }) })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
      } else if (target.__col?.endsWith('/lists')) {
        cb({ docs: [
          snapDoc('main', { name: 'הרשימה הראשית', createdAt: 1 }),
          snapDoc('shabbat', { name: 'קניות לשבת', createdAt: 2 }),
          snapDoc('old', { name: 'רשימה ישנה', archived: true, createdAt: 3 }),
        ] })
      } else if (target.__col?.endsWith('/purchases')) {
        cb({ docs: [snapDoc('p1', {
          kind: 'purchase', listId: 'main', count: 2, by: 'talmor@pinhas.shoppinglist',
          items: [{ id: 'x1', text: 'חלב', qty: 2, cat: 'מוצרי חלב' }, { id: 'x2', text: 'לחם', cat: 'לחם ומאפים' }],
          createdAt: { seconds: 10, toDate: () => new Date('2026-12-24T10:00:00') },
        })] })
      } else if (target.__col?.endsWith('/items')) {
        h.itemCb = cb
        cb({ metadata: { hasPendingWrites: false, fromCache: true }, docs: [
          snapDoc('milk1', { text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main',
            createdBy: 'talmor@pinhas.shoppinglist' }),
          snapDoc('bread1', { text: 'לחם', done: true, cat: 'לחם ומאפים', listId: 'main', due: '2026-12-26',
            createdBy: 'ehud@pinhas.shoppinglist' }),
          snapDoc('gone1', { text: 'ביצים', done: false, deleted: true, deletedAt: Date.now(),
            cat: 'מוצרי חלב', listId: 'main', createdBy: 'talmor@pinhas.shoppinglist' }),
        ] })
      }
      return () => {}
    },
    writeBatch: () => ({
      update: (ref: unknown, data: unknown) => h.ops.push(['batch.update', ref, data]),
      set: (ref: unknown, data: unknown) => h.ops.push(['batch.set', ref, data]),
      delete: (ref: unknown) => h.ops.push(['batch.delete', ref, null]),
      commit: async () => { if (h.holdCommit) await new Promise(() => {}) },
    }),
    updateDoc: async (ref: unknown, data: unknown) => { if (!(data && typeof data === 'object' && 'lastSeenAt' in data)) h.ops.push(['updateDoc', ref, data]) },
    setDoc: async (ref: unknown, data: unknown, opts?: unknown) => {
      h.ops.push(['setDoc', ref, { data, opts }])
    },
    deleteField: () => '__DELETE__',
    serverTimestamp: () => '__TS__',
    runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<void>) => {
      h.ops.push(['runTransaction', null, null])
      if (!navigator.onLine) throw new Error('offline transaction')
      await fn({
        get: async (ref: { __doc: string }) => ref.__doc.includes('/purchases/')
          ? { exists: () => true, ref, data: () => ({ kind: 'purchase', items: [] }) }
          : { exists: () => true, ref, data: () => ({
              text: 'לחם', done: true, deleted: false, listId: 'main',
              cat: 'לחם ומאפים', createdBy: 'ehud@pinhas.shoppinglist',
            }) },
        set: (ref: unknown, data: unknown) => h.ops.push(['tx.set', ref, data]),
        delete: (ref: unknown) => h.ops.push(['tx.delete', ref, null]),
      })
    },
  }
})


import App from '../../App'
import { act } from '@testing-library/react'

function setOnline(v: boolean) {
  Object.defineProperty(navigator, 'onLine', { value: v, configurable: true })
  act(() => { window.dispatchEvent(new Event(v ? 'online' : 'offline')) })
}

describe('אופליין וסנכרון', () => {
  beforeEach(() => {
    h.ops.length = 0; h.counter = 0; h.holdCommit = false; h.snapshotOptions.length = 0; localStorage.clear()
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  })
  afterEach(() => { cleanup(); vi.useRealTimers(); Object.defineProperty(navigator, 'onLine', { value: true, configurable: true }) })

  it('בלי חיבור: רואים רשימה מהמטמון, מוסיפים, נקנה, כמות ומחיקה נרשמים לתור', async () => {
    render(<App />)
    await screen.findByText('חלב')
    setOnline(false)
    expect(screen.getByText(/אין חיבור/)).toBeInTheDocument()
    h.holdCommit = true // server ack never arrives while offline
    const input = screen.getByLabelText('פריטים לקנייה, אפשר בלי פסיקים')
    fireEvent.change(input, { target: { value: 'גבינה לבנה' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    // confirmation appears without waiting for the server
    await screen.findByText(/נוספו|עודכן/)
    expect(h.ops.some(([op, , d]) => op === 'batch.set' &&
      (d as { text?: string }).text === 'גבינה לבנה')).toBe(true)
    fireEvent.click(screen.getAllByRole('button', { name: 'הוסף כמות' })[0])
    fireEvent.click(screen.getAllByRole('button', { name: 'סמן כנקנה' })[0])
    vi.useFakeTimers()
    fireEvent.click(screen.getAllByRole('button', { name: 'מחק' })[0])
    act(() => { vi.advanceTimersByTime(5000) })
    expect(h.ops).toContainEqual(['updateDoc', { __doc: 'households/h1/items/milk1' }, { qty: 2 }])
    expect(h.ops.some(([op, , d]) => op === 'updateDoc' && (d as { done?: boolean }).done === true)).toBe(true)
    expect(h.ops.some(([op, , d]) => op === 'updateDoc' && (d as { deleted?: boolean }).deleted === true)).toBe(true)
  })

  it('סיום קנייה אופליין עובד בלי טרנזקציה ומסונכרן אחר כך', async () => {
    render(<App />)
    await screen.findByText('חלב')
    setOnline(false)
    fireEvent.click(screen.getByRole('button', { name: 'סיום קנייה' }))
    fireEvent.click(await screen.findByRole('button', { name: 'שמירת קנייה (1)' }))
    await screen.findByText(/הקנייה נשמרה ותסתנכרן/)
    expect(h.ops.some(([op]) => op === 'runTransaction')).toBe(false)
    expect(h.ops.some(([op, , d]) => op === 'batch.set' &&
      (d as { kind?: string }).kind === 'purchase')).toBe(true)
    expect(h.ops).toContainEqual(['batch.delete', { __doc: 'households/h1/items/bread1' }, null])
  })

  it('חיווי סנכרון: ממתין ואז הכול מסונכרן', async () => {
    render(<App />)
    await screen.findByText('חלב')
    const docs = [
      { id: 'milk1', data: () => ({ text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main', createdBy: 'talmor@pinhas.shoppinglist' }) },
    ]
    act(() => h.itemCb?.({ metadata: { hasPendingWrites: true }, docs }))
    expect(await screen.findByText(/מסנכרן את השינויים/)).toBeInTheDocument()
    act(() => h.itemCb?.({ metadata: { hasPendingWrites: false }, docs }))
    expect(await screen.findByText(/הכול מסונכרן/)).toBeInTheDocument()
  })

  it('חיווי ברמת הפריט: ממתין מציג שעון, מסונכרן בלי, ואחרי סנכרון נעלם', async () => {
    render(<App />)
    await screen.findByText('חלב')
    // synced items show no per-item badge
    expect(screen.queryByText(/מחכה לסנכרון/)).not.toBeInTheDocument()
    const pendingDocs = [
      { id: 'milk1', metadata: { hasPendingWrites: true },
        data: () => ({ text: 'חלב', done: false, qty: 2, cat: 'מוצרי חלב', listId: 'main', createdBy: 'talmor@pinhas.shoppinglist' }) },
      { id: 'bread1', metadata: { hasPendingWrites: true },
        data: () => ({ text: 'לחם', done: true, cat: 'לחם ומאפים', listId: 'main', createdBy: 'ehud@pinhas.shoppinglist' }) },
      { id: 'gone1', metadata: { hasPendingWrites: true },
        data: () => ({ text: 'ביצים', done: false, deleted: true, deletedAt: Date.now(), cat: 'מוצרי חלב', listId: 'main', createdBy: 'talmor@pinhas.shoppinglist' }) },
    ]
    act(() => h.itemCb?.({ metadata: { hasPendingWrites: true }, docs: pendingDocs }))
    // open, bought and deleted pending items each carry the badge
    expect(await screen.findAllByText(/מחכה לסנכרון/)).toHaveLength(3)
    const syncedDocs = pendingDocs.map((d) => ({ ...d, metadata: { hasPendingWrites: false } }))
    act(() => h.itemCb?.({ metadata: { hasPendingWrites: false }, docs: syncedDocs }))
    await vi.waitFor(() => {
      expect(screen.queryByText(/מחכה לסנכרון/)).not.toBeInTheDocument()
    })
  })

  it('חיווי לא נתקע כשיש אינטרנט: שינוי מטא־דאטה בלבד מנקה ממתין', async () => {
    render(<App />)
    await screen.findByText('חלב')
    // Firestore only delivers pending->synced metadata changes when the
    // listener asks for them; otherwise the badge stays stuck online.
    for (const col of ['households/h1/lists', 'households/h1/items', 'households/h1/purchases']) {
      expect(h.snapshotOptions).toContainEqual([col, { includeMetadataChanges: true }])
    }
    const pending = [{ id: 'milk1', metadata: { hasPendingWrites: true },
      data: () => ({ text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main', createdBy: 'talmor@pinhas.shoppinglist' }) }]
    act(() => h.itemCb?.({ metadata: { hasPendingWrites: true, fromCache: true }, docs: pending }))
    expect(await screen.findByText(/מחכה לסנכרון/)).toBeInTheDocument()
    expect(screen.getByText(/מסנכרן את השינויים/)).toBeInTheDocument()
    // Same data, only metadata flips after the server ack while online.
    const synced = pending.map((d) => ({ ...d, metadata: { hasPendingWrites: false } }))
    act(() => h.itemCb?.({ metadata: { hasPendingWrites: false, fromCache: false }, docs: synced }))
    await vi.waitFor(() => {
      expect(screen.queryByText(/מחכה לסנכרון/)).not.toBeInTheDocument()
      expect(screen.queryByText(/מסנכרן את השינויים/)).not.toBeInTheDocument()
    })
    expect(await screen.findByText(/הכול מסונכרן/)).toBeInTheDocument()
  })

  it('למידה אופליין נשמרת בתור ונשלחת כשהחיבור חוזר', async () => {
    localStorage.setItem('learningQueue:u1:h1', JSON.stringify({ add: ['ממרח חרובים'], remove: [] }))
    render(<App />)
    await screen.findByText('חלב')
    // flush on ready while online sends queued learning via transaction
    await vi.waitFor(() => {
      expect(h.ops.some(([op, , d]) => op === 'tx.set' &&
        JSON.stringify(d).includes('ממרח חרובים'))).toBe(true)
    })
    expect(localStorage.getItem('learningQueue:u1:h1')).toBeNull()
  })
})
