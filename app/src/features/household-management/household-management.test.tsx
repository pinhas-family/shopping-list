// Privacy guard: a regular member must not see household management,
// and the app must only query the member's own household.
import { render, screen, cleanup } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'

const h = vi.hoisted(() => ({ ops: [] as [string, unknown, unknown][], counter: 0, cols: [] as string[] }))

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
      if (ref.__doc === 'admins/u1') return { exists: () => false, data: () => ({}) }
      if (ref.__doc === 'households/h1') return { exists: () => true, data: () => ({ name: 'משפחת פנחס' }) }
      if (ref.__doc.endsWith('/lists/main')) return { exists: () => true, data: () => ({ name: 'הרשימה הראשית' }) }
      return { exists: () => false, data: () => ({}) }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string }) => {
      const col = target.__col
      h.cols.push(col)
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
      if (target.__doc?.startsWith('admins/')) {
        const mgr = false && target.__doc === 'admins/u1'
        cb({ exists: () => mgr, data: () => ({ active: mgr }) })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
      } else if (target.__col?.endsWith('/members')) {
        h.cols.push(target.__col)
        cb({ docs: [snapDoc('u1', { emailLower: 'roey@fridkovski.shoppinglist', active: true, displayName: 'רועי' })] })
      } else if (target.__col?.endsWith('/invites')) {
        h.cols.push(target.__col)
        cb({ docs: [] })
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
        cb({ docs: [
          snapDoc('milk1', { text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main',
            createdBy: 'talmor@pinhas.shoppinglist' }),
          snapDoc('bread1', { text: 'לחם', done: true, cat: 'לחם ומאפים', listId: 'main',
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
      commit: async () => {},
    }),
    updateDoc: async (ref: unknown, data: unknown) => { if (!(data && typeof data === 'object' && 'lastSeenAt' in data)) h.ops.push(['updateDoc', ref, data]) },
    setDoc: async (ref: unknown, data: unknown, opts?: unknown) => {
      h.ops.push(['setDoc', ref, { data, opts }])
    },
    deleteField: () => '__DELETE__',
    serverTimestamp: () => '__TS__',
    runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<void>) => {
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

async function renderReady() {
  render(<App />)
  await screen.findByText('חלב')
}

describe('פרטיות משק בית', () => {
  beforeEach(() => { h.ops.length = 0; h.counter = 0; h.cols.length = 0; localStorage.clear() })
  afterEach(() => cleanup())

  it('מנהל משק בית רואה רק את הבית שלו, לא ניהול כללי', async () => {
    await renderReady()
    expect(screen.getByText('פעולות נוספות')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ניהול משקי בית' }))
      .not.toBeInTheDocument()
    const { fireEvent } = await import('@testing-library/react')
    fireEvent.click(screen.getByRole('button', { name: 'משק הבית שלי' }))
    expect(await screen.findByRole('heading', { name: 'משק הבית שלי' }))
      .toBeInTheDocument()
    expect(await screen.findByText('אנשים והזמנות — משפחת פנחס'))
      .toBeInTheDocument()
    expect(screen.queryByText('פתיחת משק בית חדש')).not.toBeInTheDocument()
    expect(screen.queryByText('משפחת בדיקה')).not.toBeInTheDocument()
    // Never queries the all-households collection or another household.
    expect(h.cols).not.toContain('households')
    expect(h.cols.some((c) => c.includes('h2'))).toBe(false)
    expect(screen.getByRole('button', { name: 'יצירת חשבון והזמנה' }))
      .toBeInTheDocument()
  })
})
