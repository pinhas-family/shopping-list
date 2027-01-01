// Integration scenarios (Story #70, Tasks #72 add + #73 purchase).
// The real App runs against one stateful mocked household: typing without
// commas splits, a duplicate merges into quantity, bought items finish into
// purchase history, and the untouched item stays on the list. No real data.
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'

type Row = Record<string, unknown>
type Entry = [string, Row]
const h = vi.hoisted(() => ({
  data: {} as Record<string, [string, Record<string, unknown>][]>,
  listeners: new Map<string, Set<(s: unknown) => void>>(),
  writes: [] as [string, string, unknown][],
  counter: 0,
}))

function initialData(): Record<string, Entry[]> {
  return {
    'households/h1/lists': [['main', { name: 'הרשימה הראשית', createdAt: 1 }]],
    'households/h1/items': [
      ['milk1', {
        text: 'חלב', done: false, due: '', cat: 'מוצרי חלב', listId: 'main', qty: 1,
        createdBy: 'ehud@pinhas.shoppinglist', createdByUid: 'u0', createdAt: 1,
      }],
      ['cheese1', {
        text: 'גבינה לבנה', done: false, due: '', cat: 'מוצרי חלב', listId: 'main', qty: 1,
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 2,
      }],
      ['eggs1', {
        text: 'ביצים', done: false, due: '', cat: 'מוצרי חלב', listId: 'main', qty: 1,
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 3,
      }],
    ],
    'households/h1/members': [
      ['u1', { uid: 'u1', emailLower: 'talmor@pinhas.shoppinglist', displayName: 'טלמור', active: true, role: 'owner' }],
      ['u0', { uid: 'u0', emailLower: 'ehud@pinhas.shoppinglist', displayName: 'אהוד', active: true, role: 'owner' }],
    ],
    'households/h1/purchases': [],
    'households/h1/featureRequests': [],
    'households/h1/invites': [],
  }
}

vi.mock('../../src/shared/firebase', () => ({
  auth: {}, db: {}, WORKER_URL: 'https://worker.example.test',
}))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => {
    cb({ uid: 'u1', email: 'talmor@pinhas.shoppinglist', displayName: 'טלמור', getIdToken: async () => 'tok-u1' })
    return () => {}
  },
  signInWithCustomToken: vi.fn(async () => {}),
  signInWithEmailAndPassword: vi.fn(async () => {}),
  signOut: vi.fn(async () => {}),
  updatePassword: vi.fn(async () => {}),
  updateProfile: vi.fn(async () => {}),
  EmailAuthProvider: { credential: vi.fn(() => ({})) },
  reauthenticateWithCredential: vi.fn(async () => {}),
  sendPasswordResetEmail: vi.fn(async () => {}),
  verifyBeforeUpdateEmail: vi.fn(async () => {}),
  verifyPasswordResetCode: vi.fn(async () => ''),
  confirmPasswordReset: vi.fn(async () => {}),
}))
vi.mock('firebase/firestore', () => {
  const snapDoc = (id: string, data: Row) => ({
    id, data: () => data, metadata: { hasPendingWrites: false },
  })
  const docsFor = (col: string) => (h.data[col] ?? []).map(([id, d]) => snapDoc(id, d))
  const notify = (col: string) => {
    h.listeners.get(col)?.forEach((cb) =>
      cb({ docs: docsFor(col), metadata: { hasPendingWrites: false } }))
  }
  const splitPath = (path: string) => {
    const i = path.lastIndexOf('/')
    return [path.slice(0, i), path.slice(i + 1)] as const
  }
  const apply = (op: string, path: string, data: unknown, record = true) => {
    const [col, id] = splitPath(path)
    const rows = h.data[col] ?? (h.data[col] = [])
    const at = rows.findIndex(([rowId]) => rowId === id)
    if (op.endsWith('.delete')) {
      if (at >= 0) rows.splice(at, 1)
    } else if (op === 'updateDoc' || op.endsWith('.update')) {
      if (at >= 0) rows[at] = [id, { ...rows[at][1], ...(data as Row) }]
    } else if (at >= 0) {
      rows[at] = [id, data as Row]
    } else {
      rows.push([id, data as Row])
    }
    if (record && !(data && typeof data === 'object' && 'lastSeenAt' in data)) {
      h.writes.push([op, path, data])
    }
    return col
  }
  const applyAll = (ops: [string, string, unknown][]) => {
    const cols = new Set(ops.map(([op, path, data]) => apply(op, path, data)))
    cols.forEach(notify)
  }
  const docSnap = (ref: { __doc: string }) => {
    const [col, id] = splitPath(ref.__doc)
    const found = (h.data[col] ?? []).find(([rowId]) => rowId === id)
    return {
      id, ref, exists: () => Boolean(found), data: () => found?.[1] ?? {},
      metadata: { hasPendingWrites: false },
    }
  }
  return {
    collection: (_db: unknown, ...path: string[]) => ({ __col: path.join('/') }),
    collectionGroup: (_db: unknown, name: string) => ({ __col: 'group:' + name }),
    doc: (...args: unknown[]) => {
      const first = args[0] as { __col?: string }
      if (first?.__col) return { __doc: first.__col + '/' + String(args[1] ?? 'new' + (++h.counter)) }
      return { __doc: args.slice(1).join('/') }
    },
    query: (col: { __col: string }, ...constraints: unknown[]) =>
      ({ __col: col.__col, __where: constraints }),
    orderBy: vi.fn(() => ({})),
    where: (field: string, _op: string, value: unknown) => ({ field, value }),
    getDoc: async (ref: { __doc: string }) => {
      if (ref.__doc === 'households/h1') {
        return { exists: () => true, data: () => ({ name: 'משפחת פנחס' }) }
      }
      return docSnap(ref)
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string }) => {
      if (target.__col === 'group:members') {
        return { docs: [{
          ref: { parent: { parent: { id: 'h1' } } },
          data: () => ({ role: 'owner', active: true }),
        }] }
      }
      if (target.__col === 'group:invites') return { docs: [] }
      if (target.__col === 'households') {
        return { docs: [snapDoc('h1', { name: 'משפחת פנחס', active: true })] }
      }
      return { docs: docsFor(target.__col) }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      if (target.__doc?.startsWith('admins/')) {
        cb({ exists: () => false, data: () => ({ active: false }) })
        return () => {}
      }
      if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
        return () => {}
      }
      if (target.__col) {
        const set = h.listeners.get(target.__col) ?? new Set()
        set.add(cb)
        h.listeners.set(target.__col, set)
        cb({ docs: docsFor(target.__col), metadata: { hasPendingWrites: false } })
        return () => { set.delete(cb) }
      }
      return () => {}
    },
    writeBatch: () => {
      const ops: [string, string, unknown][] = []
      return {
        update: (ref: { __doc: string }, data: unknown) => ops.push(['batch.update', ref.__doc, data]),
        set: (ref: { __doc: string }, data: unknown) => ops.push(['batch.set', ref.__doc, data]),
        delete: (ref: { __doc: string }) => ops.push(['batch.delete', ref.__doc, null]),
        commit: async () => applyAll(ops),
      }
    },
    updateDoc: async (ref: { __doc: string }, data: unknown) => {
      notify(apply('updateDoc', ref.__doc, data))
    },
    setDoc: async (ref: { __doc: string }, data: unknown) => {
      notify(apply('setDoc', ref.__doc, data))
    },
    deleteField: () => '__DELETE__',
    serverTimestamp: () => '__TS__',
    runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<void>) => {
      const ops: [string, string, unknown][] = []
      await fn({
        get: async (ref: { __doc: string }) => docSnap(ref),
        set: (ref: { __doc: string }, data: unknown) => ops.push(['tx.set', ref.__doc, data]),
        update: (ref: { __doc: string }, data: unknown) => ops.push(['tx.update', ref.__doc, data]),
        delete: (ref: { __doc: string }) => ops.push(['tx.delete', ref.__doc, null]),
      })
      applyAll(ops)
    },
  }
})

import App from '../../src/App'

function rowOf(name: string) {
  const row = screen.getByRole('button', { name: 'כרטיס פריט ' + name }).closest('li')
  if (!row) throw new Error('missing row ' + name)
  return within(row as HTMLElement)
}

beforeEach(() => {
  h.data = initialData()
  h.listeners.clear()
  h.writes = []
  h.counter = 0
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})
afterEach(() => cleanup())

describe('תרחיש אינטגרציה: הוספה וקנייה (#72 + #73)', () => {
  it('הקלדה בלי פסיקים מפצלת, וכפילות מתמזגת לכמות בלי שורה חדשה', async () => {
    // Start from milk only, so cheese and eggs are genuinely new.
    h.data['households/h1/items'] = h.data['households/h1/items'].slice(0, 1)
    render(<App />)
    const input = await screen.findByLabelText('פריטים לקנייה, אפשר בלי פסיקים')
    await screen.findByText('חלב')

    fireEvent.change(input, { target: { value: 'חלב גבינה לבנה ביצים' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))

    expect(await screen.findByText('נוספו 2 פריטים, 1 עודכנו בכמות')).toBeInTheDocument()
    expect(await screen.findByText('גבינה לבנה')).toBeInTheDocument()
    expect(screen.getByText('ביצים')).toBeInTheDocument()
    expect(rowOf('חלב').getByLabelText('כמות 2')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'כרטיס פריט חלב' })).toHaveLength(1)

    const items = h.data['households/h1/items']
    expect(items.map(([, d]) => d.text).sort()).toEqual(['ביצים', 'גבינה לבנה', 'חלב'])
    expect(items.find(([id]) => id === 'milk1')?.[1].qty).toBe(2)
    expect(h.writes).toContainEqual(
      ['batch.update', 'households/h1/items/milk1', { qty: 2 }])
    expect(h.writes.filter(([op, path]) =>
      op === 'batch.set' && path.startsWith('households/h1/items/'))).toHaveLength(2)
  })

  it('סימון נקנה, סיום קנייה והיסטוריה; מה שלא נקנה נשאר ברשימה', async () => {
    render(<App />)
    await screen.findByText('חלב')
    await screen.findByText('גבינה לבנה')
    await screen.findByText('ביצים')

    fireEvent.click(rowOf('חלב').getByRole('button', { name: 'סמן כנקנה' }))
    fireEvent.click(rowOf('ביצים').getByRole('button', { name: 'סמן כנקנה' }))
    await waitFor(() => expect(h.data['households/h1/items']
      .filter(([, d]) => d.done).map(([id]) => id).sort()).toEqual(['eggs1', 'milk1']))

    fireEvent.click(screen.getByText('פעולות נוספות'))
    fireEvent.click(await screen.findByRole('button', { name: 'סיום קנייה' }))
    fireEvent.click(await screen.findByRole('button', { name: 'שמירת קנייה (2)' }))

    expect(await screen.findByText('הקנייה נשמרה בהיסטוריה')).toBeInTheDocument()
    const history = (await screen.findByText('היסטוריית קניות (1)')).closest('details')
    await waitFor(() => expect(history?.textContent).toContain('חלב'))
    expect(history?.textContent).toContain('ביצים')
    expect(screen.getByText('גבינה לבנה')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'כרטיס פריט חלב' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'כרטיס פריט ביצים' })).not.toBeInTheDocument()

    const purchases = h.data['households/h1/purchases']
    expect(purchases).toHaveLength(1)
    const saved = purchases[0][1]
    expect(saved.count).toBe(2)
    expect(saved.byUid).toBe('u1')
    const snapshot = JSON.parse(String(saved.itemsJson)) as Row[]
    expect(snapshot.map((i) => i.text).sort()).toEqual(['ביצים', 'חלב'])
    expect(saved.itemCreators).toEqual({ milk1: 'u0', eggs1: 'u1' })
    expect(h.data['households/h1/items'].map(([id]) => id)).toEqual(['cheese1'])
    expect(h.writes).toContainEqual(['tx.delete', 'households/h1/items/milk1', null])
    expect(h.writes).toContainEqual(['tx.delete', 'households/h1/items/eggs1', null])
  })
})
