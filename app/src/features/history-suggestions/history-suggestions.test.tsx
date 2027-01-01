// History typing suggestions behaviour (issue #3, PRD approved by Ehud).
// Mocked Firestore/Auth only — no network and no family data. The mock
// store deliberately contains another household's purchase; the app must
// never subscribe to it or show it while signed in to the first household.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  ops: [] as [string, unknown, unknown][],
  counter: 0,
  subscriptions: [] as string[],
  authCallback: null as null | ((u: unknown) => void),
  itemsByHousehold: {} as Record<string, Record<string, unknown>[]>,
  purchasesByHousehold: {} as Record<string, Record<string, unknown>[]>,
  membersByHousehold: {} as Record<string, Record<string, unknown>[]>,
}))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => {
    h.authCallback = cb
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
  const snapDoc = (id: string, data: Record<string, unknown>) => ({
    id, data: () => data, metadata: { hasPendingWrites: false },
  })
  const householdOf = (path: string) => path.split('/')[1]
  return {
    collection: (_db: unknown, ...path: string[]) => ({ __col: path.join('/') }),
    collectionGroup: (_db: unknown, name: string) => ({ __col: 'group:' + name }),
    doc: (...args: unknown[]) => {
      const first = args[0] as { __col?: string }
      if (first?.__col) return { __doc: first.__col + '/' + (args[1] ?? 'new' + (++h.counter)) }
      return { __doc: args.slice(1).join('/') }
    },
    query: (col: { __col: string }, ...constraints: unknown[]) => ({
      __col: col.__col, constraints,
    }),
    orderBy: vi.fn(() => ({})),
    where: (field: string, op: string, value: unknown) => ({ field, op, value }),
    getDoc: async (ref: { __doc: string }) => {
      if (ref.__doc === 'households/h1') {
        return { exists: () => true, data: () => ({ name: 'משפחת פנחס' }) }
      }
      if (ref.__doc === 'households/h2') {
        return { exists: () => true, data: () => ({ name: 'משק בית אחר' }) }
      }
      if (ref.__doc.endsWith('/lists/main')) {
        return { exists: () => true, data: () => ({ name: 'הרשימה הראשית' }) }
      }
      return { exists: () => false, data: () => ({}) }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string; constraints?: { value?: unknown }[] }) => {
      if (target.__col === 'group:members') {
        const uid = target.constraints?.find((c) => c.value === 'u1' || c.value === 'u2')?.value
        const hid = uid === 'u2' ? 'h2' : 'h1'
        return { docs: [{
          ref: { parent: { parent: { id: hid } } },
          data: () => ({ role: 'member', active: true }),
        }] }
      }
      if (target.__col.endsWith('/members')) {
        const hid = householdOf(target.__col)
        return { docs: (h.membersByHousehold[hid] || [])
          .map((m, idx) => snapDoc(String(m.uid || idx), m)) }
      }
      return { docs: [] }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const path = target.__col || target.__doc || ''
      h.subscriptions.push(path)
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      if (target.__doc?.startsWith('admins/')) {
        cb({ exists: () => false, data: () => ({ active: false }) })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
      } else if (target.__col?.endsWith('/lists')) {
        cb({ docs: [snapDoc('main', { name: 'הרשימה הראשית', createdAt: 1 })],
          metadata: { hasPendingWrites: false } })
      } else if (target.__col?.endsWith('/purchases')) {
        const hid = householdOf(target.__col)
        cb({ docs: (h.purchasesByHousehold[hid] || [])
          .map((p) => snapDoc(String(p.id), p)),
          metadata: { hasPendingWrites: false } })
      } else if (target.__col?.endsWith('/items')) {
        const hid = householdOf(target.__col)
        cb({ docs: (h.itemsByHousehold[hid] || [])
          .map((i) => snapDoc(String(i.id), i)),
          metadata: { hasPendingWrites: false } })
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
        get: async () => ({ exists: () => false, data: () => ({}) }),
        set: (ref: unknown, data: unknown) => h.ops.push(['tx.set', ref, data]),
        delete: (ref: unknown) => h.ops.push(['tx.delete', ref, null]),
      })
    },
  }
})

import App from '../../App'

const purchase = (id: string, createdAt: number, items: Record<string, unknown>[]) => ({
  id, kind: 'purchase', listId: 'main', listName: 'הרשימה הראשית',
  items, count: items.length, createdAt,
})

async function renderReady() {
  render(<App />)
  await screen.findByText('חלב')
  return screen.getByLabelText('פריטים לקנייה, אפשר בלי פסיקים') as HTMLInputElement
}

describe('הצעות בהקלדה מהיסטוריית משק הבית', () => {
  beforeEach(() => {
    h.ops.length = 0
    h.counter = 0
    h.subscriptions = []
    h.authCallback = null
    h.itemsByHousehold = {
      h1: [{ id: 'milk-open', text: 'חלב', qty: 2, done: false,
        cat: 'מוצרי חלב', listId: 'main',
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 1 }],
      h2: [{ id: 'bread-open', text: 'לחם', done: false,
        cat: 'לחם ומאפים', listId: 'main',
        createdBy: 'other@example.test', createdByUid: 'u2', createdAt: 1 }],
    }
    h.purchasesByHousehold = {
      h1: [
        purchase('p1', 100, [
          { id: 'old-milk', text: 'חלב', qty: 1, cat: 'מוצרי חלב', listId: 'main' },
          { id: 'old-cheese', text: 'גבינה לבנה', qty: 1, cat: 'מוצרי חלב', listId: 'main' },
        ]),
        purchase('p2', 200, [
          { id: 'old-milk-2', text: 'חלב', qty: 1, cat: 'מוצרי חלב', listId: 'main' },
          { id: 'old-protein', text: 'חלבון', qty: 1, cat: 'מזווה ויבשים', listId: 'main' },
        ]),
      ],
      h2: [purchase('secret', 300, [
        { id: 'secret-hummus', text: 'חומוס סודי', qty: 1, cat: 'מזווה ויבשים', listId: 'main' },
      ])],
    }
    h.membersByHousehold = {
      h1: [{ uid: 'u1', emailLower: 'talmor@pinhas.shoppinglist', displayName: 'טלמור', active: true }],
      h2: [{ uid: 'u2', emailLower: 'other@example.test', displayName: 'אחר', active: true }],
    }
    localStorage.clear()
  })
  afterEach(() => cleanup())

  it('תחילת שם מציגה הצעות ולחיצה על כפילות פתוחה מעלה כמות בלי שורה חדשה', async () => {
    const input = await renderReady()
    fireEvent.change(input, { target: { value: 'חל' } })

    const group = screen.getByRole('group', { name: 'הצעות מההיסטוריה של משק הבית שלי' })
    expect(within(group).getByRole('button', { name: 'הוספת חלב מההיסטוריה' })).toBeTruthy()
    expect(within(group).getByRole('button', { name: 'הוספת חלבון מההיסטוריה' })).toBeTruthy()
    expect(within(group).queryByRole('button', { name: /חומוס סודי/ })).toBeNull()
    expect(h.subscriptions).toContain('households/h1/purchases')
    expect(h.subscriptions).not.toContain('households/h2/purchases')

    fireEvent.click(within(group).getByRole('button', { name: 'הוספת חלב מההיסטוריה' }))

    await waitFor(() => expect(h.ops).toContainEqual([
      'batch.update', { __doc: 'households/h1/items/milk-open' }, { qty: 3 },
    ]))
    expect(h.ops.some(([op, , data]) => op === 'batch.set' &&
      (data as Record<string, unknown>).text === 'חלב')).toBe(false)
    expect(input.value).toBe('')
    expect(await screen.findByText('חלב עודכן לכמות 3')).toBeTruthy()
  })

  it('לחיצה על הצעה שאינה ברשימה יוצרת אותה בקטגוריה מההיסטוריה', async () => {
    const input = await renderReady()
    fireEvent.change(input, { target: { value: 'גב' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספת גבינה לבנה מההיסטוריה' }))

    await waitFor(() => expect(h.ops.some(([op]) => op === 'batch.set')).toBe(true))
    const created = h.ops.filter(([op]) => op === 'batch.set')
      .map(([, , data]) => data as Record<string, unknown>)
    expect(created).toContainEqual(expect.objectContaining({
      text: 'גבינה לבנה', cat: 'מוצרי חלב', listId: 'main', done: false,
    }))
    expect(input.value).toBe('')
  })

  it('בלי התאמה אין הצעות וההקלדה הרגילה עדיין מוסיפה', async () => {
    const input = await renderReady()
    fireEvent.change(input, { target: { value: 'ביצים' } })
    expect(screen.queryByRole('group', { name: 'הצעות מההיסטוריה של משק הבית שלי' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    await waitFor(() => expect(h.ops.some(([op, , data]) => op === 'batch.set' &&
      (data as Record<string, unknown>).text === 'ביצים')).toBe(true))
  })

  it('מעבר משתמש ומשק בית מנקה הקלדה והצעות קודמות ומציג רק את החדשות', async () => {
    const input = await renderReady()
    fireEvent.change(input, { target: { value: 'חל' } })
    expect(screen.getByRole('button', { name: 'הוספת חלב מההיסטוריה' })).toBeTruthy()
    expect(h.subscriptions).not.toContain('households/h2/purchases')

    await act(async () => {
      h.authCallback?.({ uid: 'u2', email: 'other@example.test', getIdToken: async () => 'token2' })
    })
    await screen.findByText('לחם')

    const nextInput = screen.getByLabelText('פריטים לקנייה, אפשר בלי פסיקים') as HTMLInputElement
    expect(nextInput.value).toBe('')
    expect(screen.queryByRole('button', { name: 'הוספת חלב מההיסטוריה' })).toBeNull()

    fireEvent.change(nextInput, { target: { value: 'חל' } })
    expect(screen.queryByRole('group', { name: 'הצעות מההיסטוריה של משק הבית שלי' })).toBeNull()

    fireEvent.change(nextInput, { target: { value: 'חו' } })
    expect(screen.getByRole('button', { name: 'הוספת חומוס סודי מההיסטוריה' })).toBeTruthy()
    expect(h.subscriptions).toContain('households/h2/purchases')
  })
})
