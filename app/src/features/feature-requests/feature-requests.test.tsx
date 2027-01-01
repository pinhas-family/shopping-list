// Feature-request household discussion behaviour (issue #4, PRD approved
// by Ehud). Mocked Firestore/Auth only — no network and no family data.
// The mock store deliberately contains another household's request and
// comments; the app must never subscribe to or show them.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  ops: [] as [string, unknown, unknown][],
  counter: 0,
  subscriptions: [] as string[],
  authCallback: null as null | ((u: unknown) => void),
  requestsByHousehold: {} as Record<string, Record<string, unknown>[]>,
  commentsByPath: {} as Record<string, Record<string, unknown>[]>,
  failMembershipQuery: false,
  emptyMembershipQuery: false,
}))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => {
    h.authCallback = cb
    cb({ uid: 'u1', email: 'achiya@pinhas.shoppinglist', displayName: 'אחיה', getIdToken: async () => 'token' })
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
      if (ref.__doc === 'households/h1/members/uAdmin') {
        return { exists: () => true, data: () => ({ role: 'owner', active: true }) }
      }
      if (ref.__doc === 'users/u1') {
        return { exists: () => true, data: () => ({ displayName: 'אחיה' }) }
      }
      if (ref.__doc === 'users/uAdmin') {
        return { exists: () => true, data: () => ({ displayName: 'אהוד' }) }
      }
      return { exists: () => false, data: () => ({}) }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string; constraints?: { value?: unknown }[] }) => {
      if (target.__col === 'group:members') {
        if (h.failMembershipQuery) throw new Error('unavailable')
        if (h.emptyMembershipQuery) return { docs: [] }
        const uid = target.constraints?.find((c) =>
          ['u1', 'u2', 'uAdmin'].includes(String(c.value)))?.value
        const hid = uid === 'u2' ? 'h2' : 'h1'
        return { docs: [{
          ref: { parent: { parent: { id: hid } } },
          data: () => ({ role: 'member', active: true }),
        }] }
      }
      if (target.__col.endsWith('/members')) {
        const hid = householdOf(target.__col)
        const members = hid === 'h1'
          ? [
              { uid: 'u1', emailLower: 'achiya@pinhas.shoppinglist', displayName: 'אחיה', active: true },
              { uid: 'uAdmin', emailLower: 'ehud.pinhas2@gmail.com', displayName: 'אהוד', active: true },
            ]
          : [{ uid: 'u2', emailLower: 'other@example.test', displayName: 'אחר', active: true }]
        return { docs: members.map((m) => snapDoc(m.uid, m)) }
      }
      return { docs: [] }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const path = target.__col || target.__doc || ''
      h.subscriptions.push(path)
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      if (target.__doc?.startsWith('admins/')) {
        const isAdmin = target.__doc === 'admins/uAdmin'
        cb({ exists: () => isAdmin, data: () => ({ active: isAdmin }) })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
      } else if (target.__col?.endsWith('/comments')) {
        cb({ docs: (h.commentsByPath[target.__col] || [])
          .map((c) => snapDoc(String(c.id), c)),
          metadata: { hasPendingWrites: false } })
      } else if (target.__col?.endsWith('/featureRequests')) {
        const hid = householdOf(target.__col)
        cb({ docs: (h.requestsByHousehold[hid] || [])
          .map((r) => snapDoc(String(r.id), r)),
          metadata: { hasPendingWrites: false } })
      } else if (target.__col?.endsWith('/lists')) {
        cb({ docs: [snapDoc('main', { name: 'הרשימה הראשית', createdAt: 1 })],
          metadata: { hasPendingWrites: false } })
      } else if (target.__col?.endsWith('/items')) {
        const hid = householdOf(target.__col)
        const text = hid === 'h1' ? 'חלב' : 'לחם'
        cb({ docs: [snapDoc('item1', {
          text, qty: 1, done: false, cat: 'אחר', listId: 'main',
          createdBy: 'achiya@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 1,
        })], metadata: { hasPendingWrites: false } })
      } else if (target.__col?.endsWith('/purchases')) {
        cb({ docs: [], metadata: { hasPendingWrites: false } })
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

async function openFeatureRequests() {
  fireEvent.click(screen.getByText('פעולות נוספות'))
  fireEvent.click(await screen.findByRole('button', { name: "בקשת פיצ'ר" }))
  return screen.findByRole('dialog', { name: "בקשות פיצ'ר" })
}

describe('בקשת פיצ׳ר בדיון משק בית', () => {
  beforeEach(() => {
    h.ops.length = 0
    h.counter = 0
    h.subscriptions = []
    h.authCallback = null
    h.requestsByHousehold = {
      h1: [{
        id: 'req1', title: 'חיפוש ברשימה', body: 'קשה למצוא פריט',
        status: 'discussion', votes: { uAdmin: 1, u1: -1 },
        createdBy: 'achiya@pinhas.shoppinglist', createdByUid: 'u1',
        createdByName: 'אחיה', createdAt: 1,
      }],
      h2: [{
        id: 'secret', title: 'בקשה סודית', body: '', status: 'discussion',
        votes: {}, createdBy: 'other@example.test', createdByUid: 'u2',
        createdByName: 'אחר', createdAt: 1,
      }],
    }
    h.commentsByPath = {
      'households/h1/featureRequests/req1/comments': [{
        id: 'c1', text: 'רעיון טוב', createdByUid: 'uAdmin',
        createdByName: 'אהוד', createdAt: 1,
      }],
      'households/h2/featureRequests/secret/comments': [{
        id: 'c-secret', text: 'תגובה סודית', createdByUid: 'u2',
        createdByName: 'אחר', createdAt: 1,
      }],
    }
    h.failMembershipQuery = false
    h.emptyMembershipQuery = false
    localStorage.clear()
  })
  afterEach(() => cleanup())

  it('רואה רק את משק הבית שלו, שולח בקשה, מצביע ומשנה ומגיב', async () => {
    render(<App />)
    await screen.findByText('חלב')
    const dialog = await openFeatureRequests()

    expect(within(dialog).getByText('חיפוש ברשימה')).toBeTruthy()
    expect(within(dialog).queryByText('בקשה סודית')).toBeNull()
    expect(h.subscriptions).toContain('households/h1/featureRequests')
    expect(h.subscriptions).not.toContain('households/h2/featureRequests')
    // Regular member: no manager decision controls.
    expect(within(dialog).queryByRole('button', { name: 'אשר להעברה' })).toBeNull()

    fireEvent.change(within(dialog).getByLabelText('מה הייתם רוצים?'),
      { target: { value: 'שיתוף הרשימה בוואטסאפ' } })
    fireEvent.change(within(dialog).getByLabelText('למה זה יעזור? (לא חובה)'),
      { target: { value: 'לשלוח למי שבחנות' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'שליחת בקשה לדיון' }))
    await waitFor(() => expect(h.ops.some(([op, ref, data]) =>
      op === 'setDoc' &&
      String((ref as { __doc: string }).__doc).startsWith('households/h1/featureRequests/') &&
      (data as Record<string, unknown>).title === 'שיתוף הרשימה בוואטסאפ' &&
      (data as Record<string, unknown>).status === 'discussion')).toBe(true))

    // My existing down-vote: pressing down again removes it, then up sets it.
    expect(within(dialog).getByRole('button', { name: 'נגד חיפוש ברשימה' })
      .getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(within(dialog).getByRole('button', { name: 'נגד חיפוש ברשימה' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'בעד חיפוש ברשימה' }))
    await waitFor(() => expect(h.ops).toContainEqual([
      'updateDoc', { __doc: 'households/h1/featureRequests/req1' },
      { 'votes.u1': '__DELETE__' },
    ]))
    expect(h.ops).toContainEqual([
      'updateDoc', { __doc: 'households/h1/featureRequests/req1' }, { 'votes.u1': 1 },
    ])

    // Discussion: own household comment shown, new comment written there.
    fireEvent.click(within(dialog).getByRole('button',
      { name: 'פתיחת דיון על חיפוש ברשימה' }))
    expect(await within(dialog).findByText('רעיון טוב')).toBeTruthy()
    expect(within(dialog).queryByText('תגובה סודית')).toBeNull()
    expect(h.subscriptions).toContain('households/h1/featureRequests/req1/comments')
    expect(h.subscriptions).not.toContain('households/h2/featureRequests/secret/comments')
    fireEvent.change(within(dialog).getByLabelText('תגובה לדיון'),
      { target: { value: 'מסכים, זה יעזור' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'תגובה' }))
    await waitFor(() => expect(h.ops.some(([op, ref, data]) =>
      op === 'setDoc' &&
      String((ref as { __doc: string }).__doc)
        .startsWith('households/h1/featureRequests/req1/comments/') &&
      (data as Record<string, unknown>).text === 'מסכים, זה יעזור')).toBe(true))
  })

  it('מנהל חבר במשק הבית קובע העברה', async () => {
    render(<App />)
    await screen.findByText('חלב')
    await act(async () => {
      h.authCallback?.({ uid: 'uAdmin', email: 'ehud.pinhas2@gmail.com', displayName: 'אהוד', getIdToken: async () => 'token' })
    })
    await screen.findByText('חלב')
    const dialog = await openFeatureRequests()
    fireEvent.click(within(dialog).getByRole('button', { name: 'אשר להעברה' }))
    await waitFor(() => expect(h.ops).toContainEqual([
      'updateDoc', { __doc: 'households/h1/featureRequests/req1' },
      { status: 'approved', decidedByUid: 'uAdmin', decidedAt: '__TS__' },
    ]))
  })

  it('מעבר משתמש ומשק בית סוגר דיון קודם ומציג רק את החדש', async () => {
    render(<App />)
    await screen.findByText('חלב')
    const dialog = await openFeatureRequests()
    expect(within(dialog).getByText('חיפוש ברשימה')).toBeTruthy()

    await act(async () => {
      h.authCallback?.({ uid: 'u2', email: 'other@example.test', displayName: 'אחר', getIdToken: async () => 'token2' })
    })
    await screen.findByText('לחם')
    expect(screen.queryByRole('dialog', { name: "בקשות פיצ'ר" })).toBeNull()

    const nextDialog = await openFeatureRequests()
    expect(within(nextDialog).getByText('בקשה סודית')).toBeTruthy()
    expect(within(nextDialog).queryByText('חיפוש ברשימה')).toBeNull()
  })
})

describe('נפילת שאילתת חברות לא מפילה למצב ישן', () => {
  it('תפריט כולל בקשת פיצ׳ר גם כששאילתת החברות נכשלת', async () => {
    h.failMembershipQuery = true
    localStorage.setItem('household:uAdmin', 'h1')
    render(<App />)
    await act(async () => {
      h.authCallback?.({ uid: 'uAdmin', email: 'ehud.pinhas2@gmail.com', displayName: 'אהוד', getIdToken: async () => 'token' })
    })
    await screen.findByText('חלב')
    fireEvent.click(screen.getByText('פעולות נוספות'))
    expect(await screen.findByRole('button', { name: "בקשת פיצ'ר" })).toBeTruthy()
    expect(h.subscriptions).toContain('households/h1/featureRequests')
    expect(h.subscriptions).not.toContain('items')
  })
})

describe('שאילתת חברות ריקה לא מפילה למצב ישן', () => {
  it('תפריט כולל בקשת פיצ׳ר גם כשהשאילתה מחזירה ריק מהמטמון', async () => {
    cleanup()
    h.emptyMembershipQuery = true
    h.failMembershipQuery = false
    h.subscriptions = []
    localStorage.clear()
    localStorage.setItem('household:uAdmin', 'h1')
    render(<App />)
    await act(async () => {
      h.authCallback?.({ uid: 'uAdmin', email: 'ehud.pinhas2@gmail.com', displayName: 'אהוד', getIdToken: async () => 'token' })
    })
    await screen.findAllByText('חלב')
    fireEvent.click(screen.getByText('פעולות נוספות'))
    expect(await screen.findByRole('button', { name: "בקשת פיצ'ר" })).toBeTruthy()
    expect(h.subscriptions).not.toContain('items')
    h.emptyMembershipQuery = false
  })
})
