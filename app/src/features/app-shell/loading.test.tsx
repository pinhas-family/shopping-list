// Startup loading (issue #53): the list opens from the cached
// membership and cached items without waiting for invites, household
// name or display names; deferred listeners still arrive.
// Mocked Firestore/Auth only — no network and no family data.
import { render, screen, cleanup } from '@testing-library/react'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { scheduleDeferred } from './loading'

const h = vi.hoisted(() => ({ subscribed: [] as string[] }))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://worker.test' }))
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
  signInWithCustomToken: vi.fn(), updateProfile: vi.fn(async () => {}),
  verifyBeforeUpdateEmail: vi.fn(async () => {}),
}))
vi.mock('firebase/firestore', () => {
  const snapDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data, metadata: {} })
  const never = () => new Promise(() => {})
  return {
    collection: (_db: unknown, ...path: string[]) => ({ __col: path.join('/') }),
    collectionGroup: (_db: unknown, name: string) => ({ __col: 'group:' + name }),
    doc: (...args: unknown[]) => {
      const first = args[0] as { __col?: string }
      if (first?.__col) return { __doc: first.__col + '/' + (args[1] ?? 'new') }
      return { __doc: args.slice(1).join('/') }
    },
    query: (col: { __col: string }) => ({ __col: col.__col }),
    orderBy: vi.fn(), where: vi.fn(),
    // Household name and members never arrive: the list must not wait.
    getDoc: never,
    getDocs: (target: { __col: string }) =>
      target.__col === 'group:invites' || target.__col.endsWith('/members')
        ? never()
        : Promise.resolve({ docs: [] }),
    // Cached active membership: opens the household immediately.
    getDocsFromCache: async () => ({ docs: [{
      ref: { parent: { parent: { id: 'h1' } } },
      data: () => ({ role: 'owner', active: true }),
    }] }),
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      h.subscribed.push(target.__col || target.__doc || '')
      if (target.__col?.endsWith('/lists')) {
        cb({ docs: [snapDoc('main', { name: 'הרשימה הראשית', createdAt: 1 })], metadata: {} })
      } else if (target.__col?.endsWith('/items')) {
        cb({ docs: [snapDoc('milk1', {
          text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main',
          createdBy: 'ehud@pinhas.shoppinglist',
        })], metadata: {} })
      } else if (target.__col?.endsWith('/purchases')) {
        cb({ docs: [snapDoc('p1', {
          kind: 'purchase', listId: 'main', count: 1, by: 'ehud@pinhas.shoppinglist',
          items: [{ id: 'x1', text: 'לחם', qty: 1 }],
          createdAt: { seconds: 10, toDate: () => new Date('2026-12-24T10:00:00') },
        })], metadata: {} })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
      } else if (target.__doc?.startsWith('admins/')) {
        cb({ exists: () => false, data: () => ({}) })
      } else if (target.__doc?.startsWith('users/')) {
        cb({ exists: () => false, data: () => ({}) })
      }
      return () => {}
    },
    writeBatch: () => ({ update: vi.fn(), set: vi.fn(), delete: vi.fn(), commit: async () => {} }),
    updateDoc: async () => {},
    setDoc: async () => {},
    deleteField: () => '__DELETE__',
    serverTimestamp: () => '__TS__',
    runTransaction: async () => {},
  }
})

import App from '../../App'

afterEach(() => { cleanup(); h.subscribed = [] })

describe('startup loading (issue #53)', () => {
  it('shows the cached list without waiting for invites, name or members', async () => {
    render(<App />)
    expect(await screen.findByText('חלב')).toBeTruthy()
    expect(screen.getByText('פעולות נוספות')).toBeTruthy()
  })

  it('still subscribes deferred purchases after first paint', async () => {
    render(<App />)
    await screen.findByText('חלב')
    expect(await screen.findByText(/היסטוריית קניות|קניות קודמות/)).toBeTruthy()
    expect(h.subscribed.some((c) => c.endsWith('/purchases'))).toBe(true)
    expect(h.subscribed.some((c) => c.endsWith('/featureRequests'))).toBe(true)
  })

  it('scheduleDeferred runs later and cancel prevents it', async () => {
    const fn = vi.fn()
    const cancel = scheduleDeferred(fn)
    cancel()
    await new Promise((r) => setTimeout(r, 20))
    expect(fn).not.toHaveBeenCalled()
    const fn2 = vi.fn()
    scheduleDeferred(fn2)
    await vi.waitFor(() => expect(fn2).toHaveBeenCalled())
  })
})
