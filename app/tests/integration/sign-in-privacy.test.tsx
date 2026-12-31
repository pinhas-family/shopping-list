// Integration scenarios (Story #70, Tasks #71 sign-in + #74 privacy).
// One mocked backend holds TWO households with secret items. The real
// App runs end to end: private code link -> choose password -> own list
// only; sign out/in as the other household; global admin manages people
// without ever querying the other household's lists. No real data.
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  user: null as null | Row,
  authCb: null as null | ((u: unknown) => void),
  reads: [] as string[],
  subscriptions: [] as string[],
  writes: [] as [string, string, unknown][],
  counter: 0,
  updatePassword: vi.fn(async () => {}),
}))

const USERS: Record<string, Row> = {
  u1: { uid: 'u1', email: 'talmor@pinhas.shoppinglist', displayName: 'טלמור', getIdToken: async () => 'tok-u1' },
  u2: { uid: 'u2', email: 'anava@klinger.shoppinglist', displayName: 'ענוה', getIdToken: async () => 'tok-u2' },
  uAdmin: { uid: 'uAdmin', email: 'ehud.pinhas2@gmail.com', displayName: 'אהוד', getIdToken: async () => 'tok-admin' },
}
const MEMBERSHIP: Record<string, { hid: string; role: string }> = {
  u1: { hid: 'h1', role: 'owner' },
  u2: { hid: 'h2', role: 'owner' },
  uAdmin: { hid: 'h1', role: 'owner' },
}
const DATA: Record<string, [string, Row][]> = {
  'households/h1/lists': [['main', { name: 'הרשימה הראשית', createdAt: 1 }]],
  'households/h2/lists': [['main', { name: 'רשימה סודית אחרת', createdAt: 1 }]],
  'households/h1/items': [['milk1', {
    text: 'חלב של בית אחד', done: false, cat: 'מוצרי חלב', listId: 'main',
    createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 1,
  }]],
  'households/h2/items': [['secret1', {
    text: 'סוד של בית אחר', done: false, cat: 'אחר', listId: 'main',
    createdBy: 'anava@klinger.shoppinglist', createdByUid: 'u2', createdAt: 1,
  }]],
  'households/h1/members': [
    ['u1', { uid: 'u1', emailLower: 'talmor@pinhas.shoppinglist', displayName: 'טלמור', active: true, role: 'owner' }],
    ['uAdmin', { uid: 'uAdmin', emailLower: 'ehud.pinhas2@gmail.com', displayName: 'אהוד', active: true, role: 'owner' }],
  ],
  'households/h2/members': [
    ['u2', { uid: 'u2', emailLower: 'anava@klinger.shoppinglist', displayName: 'ענוה', active: true, role: 'owner' }],
  ],
  'households/h1/purchases': [],
  'households/h2/purchases': [['p-secret', {
    kind: 'purchase', listId: 'main', count: 1, by: 'anava@klinger.shoppinglist',
    items: [{ id: 's1', text: 'קנייה סודית אחרת', qty: 1 }], createdAt: 1,
  }]],
  'households/h1/featureRequests': [],
  'households/h2/featureRequests': [['fr-secret', {
    text: 'בקשה סודית אחרת', by: 'anava@klinger.shoppinglist', createdAt: 1, votes: {},
  }]],
  'households/h1/invites': [],
  'households/h2/invites': [],
}

vi.mock('../../src/shared/firebase', () => ({
  auth: {}, db: {}, WORKER_URL: 'https://worker.example.test',
}))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => {
    h.authCb = cb
    cb(h.user)
    return () => {}
  },
  signInWithCustomToken: async (_a: unknown, token: string) => {
    h.user = USERS[token.replace('token-', '')]
    h.authCb?.(h.user)
  },
  signInWithEmailAndPassword: async (_a: unknown, email: string) => {
    h.user = Object.values(USERS).find((u) => u.email === email) ?? null
    if (!h.user) throw Object.assign(new Error('bad'), { code: 'auth/invalid-credential' })
    h.authCb?.(h.user)
  },
  signOut: async () => { h.user = null; h.authCb?.(null) },
  updatePassword: h.updatePassword,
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
  const docsFor = (col: string) => (DATA[col] ?? []).map(([id, d]) => snapDoc(id, d))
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
      h.reads.push(ref.__doc)
      if (ref.__doc === 'admins/uAdmin') return { exists: () => true, data: () => ({ active: true }) }
      if (ref.__doc === 'households/h1') return { exists: () => true, data: () => ({ name: 'משפחת פנחס' }) }
      if (ref.__doc === 'households/h2') return { exists: () => true, data: () => ({ name: 'משפחת קלינגר' }) }
      const member = ref.__doc.match(/^households\/(h\d)\/members\/(\w+)$/)
      if (member && MEMBERSHIP[member[2]]?.hid === member[1]) {
        return { exists: () => true, data: () => ({ active: true, role: MEMBERSHIP[member[2]].role }) }
      }
      if (ref.__doc.endsWith('/lists/main')) return { exists: () => true, data: () => ({ name: 'הרשימה הראשית' }) }
      return { exists: () => false, data: () => ({}) }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string; __where?: { field: string; value: unknown }[] }) => {
      h.reads.push(target.__col)
      if (target.__col === 'group:members') {
        const uid = String(target.__where?.find((w) => w.field === 'uid')?.value ?? '')
        const m = MEMBERSHIP[uid]
        return { docs: m ? [{
          ref: { parent: { parent: { id: m.hid } } },
          data: () => ({ role: m.role, active: true }),
        }] : [] }
      }
      if (target.__col === 'group:invites') return { docs: [] }
      if (target.__col === 'households') return { docs: [
        snapDoc('h1', { name: 'משפחת פנחס', active: true }),
        snapDoc('h2', { name: 'משפחת קלינגר', active: true }),
      ] }
      return { docs: docsFor(target.__col) }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      const path = target.__col ?? target.__doc ?? ''
      h.subscriptions.push(path)
      if (target.__doc?.startsWith('admins/')) {
        const active = target.__doc === 'admins/uAdmin'
        cb({ exists: () => active, data: () => ({ active }) })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
      } else if (target.__col) {
        cb({ docs: docsFor(target.__col), metadata: { hasPendingWrites: false } })
      }
      return () => {}
    },
    writeBatch: () => ({
      update: (ref: { __doc: string }, data: unknown) => h.writes.push(['batch.update', ref.__doc, data]),
      set: (ref: { __doc: string }, data: unknown) => h.writes.push(['batch.set', ref.__doc, data]),
      delete: (ref: { __doc: string }) => h.writes.push(['batch.delete', ref.__doc, null]),
      commit: async () => {},
    }),
    updateDoc: async (ref: { __doc: string }, data: unknown) => {
      if (!(data && typeof data === 'object' && 'lastSeenAt' in data)) {
        h.writes.push(['updateDoc', ref.__doc, data])
      }
    },
    setDoc: async (ref: { __doc: string }, data: unknown) => {
      h.writes.push(['setDoc', ref.__doc, data])
    },
    deleteField: () => '__DELETE__',
    serverTimestamp: () => '__TS__',
    runTransaction: async () => {},
  }
})

import App from '../../src/App'

const otherHouseholdData = (paths: string[], own: string) =>
  paths.filter((p) => /^households\/h\d\/(lists|items|purchases|featureRequests)/.test(p)
    && !p.startsWith('households/' + own + '/'))

beforeEach(() => {
  h.user = null
  h.reads = []
  h.subscriptions = []
  h.writes = []
  h.counter = 0
  h.updatePassword.mockClear()
  localStorage.clear()
  window.history.replaceState(null, '', '/')
  globalThis.fetch = vi.fn(async (url: string, init?: unknown) => {
    expect(String(url)).toContain('/login-code/redeem')
    const body = JSON.parse((init as { body: string }).body)
    if (body.email === 'talmor@pinhas.shoppinglist' && body.code === '12345678') {
      return { ok: true, json: async () => ({ token: 'token-u1' }) }
    }
    return { ok: false, status: 401, json: async () => ({ error: 'bad_code' }) }
  }) as unknown as typeof fetch
})
afterEach(() => cleanup())

describe('תרחיש אינטגרציה: כניסה ופרטיות (#71 + #74)', () => {
  it('קישור קוד פרטי, בחירת סיסמה, ורק רשימת הבית שלי', async () => {
    window.history.replaceState(null, '', '/?login=code&u=talmor.pinhas&c=12345678')
    render(<App />)
    expect(screen.getByLabelText('שם כניסה')).toHaveValue('talmor.pinhas')
    expect(window.location.href).not.toContain('12345678')
    fireEvent.click(screen.getByRole('button', { name: 'כניסה' }))

    // Choose-password follows code sign-in in the same scenario.
    expect(await screen.findByRole('dialog', { name: 'בחירת סיסמה' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('סיסמה חדשה (לפחות 6 תווים)'),
      { target: { value: 'secret1' } })
    fireEvent.change(screen.getByLabelText('אימות סיסמה חדשה'),
      { target: { value: 'secret1' } })
    fireEvent.click(screen.getByRole('button', { name: 'שמירת סיסמה' }))
    await waitFor(() => expect(h.updatePassword).toHaveBeenCalledWith(USERS.u1, 'secret1'))

    expect(await screen.findByText('חלב של בית אחד')).toBeInTheDocument()
    expect(screen.queryByText('סוד של בית אחר')).not.toBeInTheDocument()
    expect(screen.queryByText('רשימה סודית אחרת')).not.toBeInTheDocument()
    expect(screen.queryByText('בקשה סודית אחרת')).not.toBeInTheDocument()

    // Deferred household data also stays inside h1.
    await waitFor(() => expect(h.subscriptions).toContain('households/h1/purchases'))
    expect(otherHouseholdData(h.subscriptions, 'h1')).toEqual([])
    expect(otherHouseholdData(h.reads, 'h1')).toEqual([])

    // Adding writes only to the signed-in household.
    fireEvent.change(screen.getByLabelText('פריטים לקנייה, אפשר בלי פסיקים'),
      { target: { value: 'לחם' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    await waitFor(() => expect(h.writes.some(([op, path]) =>
      op === 'batch.set' && path.startsWith('households/h1/items/'))).toBe(true))
    expect(h.writes.every(([, path]) => !path.startsWith('households/h2/'))).toBe(true)
  })

  it('יציאה וכניסה כמשק בית אחר מחליפה את כל הנתונים הנראים', async () => {
    h.user = USERS.u1
    render(<App />)
    expect(await screen.findByText('חלב של בית אחד')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'יציאה' }))
    expect(await screen.findByLabelText('קוד כניסה')).toBeInTheDocument()
    expect(screen.queryByText('חלב של בית אחד')).not.toBeInTheDocument()

    h.reads = []
    h.subscriptions = []
    fireEvent.click(screen.getByRole('button', { name: 'כניסה עם סיסמה' }))
    fireEvent.change(screen.getByLabelText('שם כניסה'), { target: { value: 'anava.klinger' } })
    fireEvent.change(screen.getByLabelText('סיסמה'), { target: { value: 'secret1' } })
    fireEvent.click(screen.getByRole('button', { name: 'כניסה' }))

    expect(await screen.findByText('סוד של בית אחר')).toBeInTheDocument()
    expect(screen.queryByText('חלב של בית אחד')).not.toBeInTheDocument()
    await waitFor(() => expect(h.subscriptions).toContain('households/h2/purchases'))
    expect(otherHouseholdData(h.subscriptions, 'h2')).toEqual([])
    expect(otherHouseholdData(h.reads, 'h2')).toEqual([])
  })

  it('מנהל כללי מנהל אנשים בבית אחר בלי לקרוא את רשימותיו', async () => {
    h.user = USERS.uAdmin
    render(<App />)
    expect(await screen.findByText('חלב של בית אחד')).toBeInTheDocument()
    fireEvent.click(screen.getByText('פעולות נוספות'))
    fireEvent.click(await screen.findByRole('button', { name: 'ניהול משקי בית' }))
    expect(await screen.findByText('משפחת קלינגר')).toBeInTheDocument()

    const peopleButtons = await screen.findAllByRole('button', { name: 'אנשים והזמנות' })
    fireEvent.click(peopleButtons[1])
    expect(await screen.findByText('אנשים והזמנות — משפחת קלינגר')).toBeInTheDocument()
    expect(await screen.findByText('ענוה')).toBeInTheDocument()

    // People management is allowed; the other household's content is not.
    expect(screen.queryByText('סוד של בית אחר')).not.toBeInTheDocument()
    expect(screen.queryByText('קנייה סודית אחרת')).not.toBeInTheDocument()
    expect(otherHouseholdData(h.subscriptions, 'h1')).toEqual([])
    expect(otherHouseholdData(h.reads, 'h1')).toEqual([])
  })
})
