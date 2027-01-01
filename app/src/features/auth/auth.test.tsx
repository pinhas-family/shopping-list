// Login code (no password) + display name behaviour. Mocked Auth/Firestore/fetch.
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'

const h = vi.hoisted(() => ({
  ops: [] as [string, unknown, unknown][],
  user: null as null | Record<string, unknown>,
  customToken: vi.fn(async () => {}),
  updateProfile: vi.fn(async () => {}),
  fetchImpl: null as null | ((url: string, init?: unknown) => Promise<unknown>),
  authCb: null as null | ((u: unknown) => void),
  signOutMock: vi.fn(async () => { h.authCb?.(null) }),
  passwordLogin: vi.fn(async () => {}),
  reauth: vi.fn(async () => {}),
  updatePasswordMock: vi.fn(async () => {}),
  sendReset: vi.fn(async () => {}),
  verifyEmail: vi.fn(async () => {}),
  noMembership: false,
  inviteQueryFails: false,
}))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => {
    h.authCb = cb
    cb(h.user)
    return () => {}
  },
  signInWithEmailAndPassword: h.passwordLogin,
  signInWithCustomToken: h.customToken,
  updateProfile: h.updateProfile,
  signOut: h.signOutMock,
  EmailAuthProvider: { credential: vi.fn(() => ({})) },
  reauthenticateWithCredential: h.reauth,
  updatePassword: h.updatePasswordMock,
  sendPasswordResetEmail: h.sendReset,
  verifyBeforeUpdateEmail: h.verifyEmail,
  verifyPasswordResetCode: vi.fn(async () => ''),
  confirmPasswordReset: vi.fn(async () => {}),
}))
vi.mock('firebase/firestore', () => {
  const snapDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data })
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
    getDoc: async (ref: { __doc: string }) => {
      if (ref.__doc === 'admins/u1') return { exists: () => true, data: () => ({ active: true }) }
      if (ref.__doc === 'households/h1') return { exists: () => true, data: () => ({ name: 'משפחת פנחס' }) }
      if (ref.__doc.endsWith('/lists/main')) return { exists: () => true, data: () => ({ name: 'הרשימה הראשית' }) }
      return { exists: () => false, data: () => ({}) }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string }) => {
      const col = target.__col
      if (col === 'group:invites' && h.inviteQueryFails) {
        throw Object.assign(new Error('query requires an index'),
          { code: 'failed-precondition' })
      }
      if (col === 'group:members') return { docs: h.noMembership ? [] : [{
        ref: { parent: { parent: { id: 'h1' } } },
        data: () => ({ role: 'owner', active: true }),
      }] }
      if (col === 'households') return { docs: [snapDoc('h1', { name: 'משפחת פנחס', active: true })] }
      if (col.endsWith('/members')) return { docs: [
        snapDoc('u1', { emailLower: 'ehud.pinhas2@gmail.com', active: true }),
        snapDoc('u9', {
          emailLower: 'talmor@pinhas.shoppinglist', active: true,
          displayName: 'טלמור המלכה',
        }),
      ] }
      return { docs: [] }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      if (target.__doc?.startsWith('admins/')) {
        const mgr = true && target.__doc === 'admins/u1'
        cb({ exists: () => mgr, data: () => ({ active: mgr }) })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
      } else if (target.__col?.endsWith('/lists')) {
        cb({ docs: [snapDoc('main', { name: 'הרשימה הראשית', createdAt: 1 })] })
      } else if (target.__col?.endsWith('/items')) {
        cb({ docs: [
          snapDoc('milk1', { text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main',
            createdBy: 'talmor@pinhas.shoppinglist' }),
        ] })
      } else if (target.__col?.endsWith('/purchases')) {
        cb({ docs: [] })
      } else if (target.__col?.endsWith('/members')) {
        cb({ docs: [
          snapDoc('u1', { emailLower: 'ehud.pinhas2@gmail.com', active: true }),
          snapDoc('u9', { emailLower: 'talmor@pinhas.shoppinglist', active: true,
            displayName: 'טלמור המלכה' }),
        ] })
      } else if (target.__col?.endsWith('/invites')) {
        cb({ docs: [] })
      }
      return () => {}
    },
    writeBatch: () => ({
      update: vi.fn(), set: vi.fn(), delete: vi.fn(), commit: async () => {},
    }),
    updateDoc: async (ref: unknown, data: unknown) => { if (!(data && typeof data === 'object' && 'lastSeenAt' in data)) h.ops.push(['updateDoc', ref, data]) },
    setDoc: async (ref: unknown, data: unknown, opts?: unknown) => {
      h.ops.push(['setDoc', ref, { data, opts }])
    },
    deleteField: () => '__DELETE__',
    serverTimestamp: () => '__TS__',
    runTransaction: async () => {},
  }
})

import App from '../../App'

const ADMIN = {
  uid: 'u1', email: 'ehud.pinhas2@gmail.com', displayName: '',
  getIdToken: async () => 'token',
}

beforeEach(() => {
  h.ops = []
  h.user = null
  h.noMembership = false
  h.inviteQueryFails = false
  localStorage.clear()
  h.customToken.mockClear()
  h.updateProfile.mockClear()
  h.signOutMock.mockClear()
  h.passwordLogin.mockClear()
  h.reauth.mockClear()
  h.updatePasswordMock.mockClear()
  h.sendReset.mockClear()
  h.verifyEmail.mockClear()
  h.fetchImpl = null
  window.history.replaceState(null, '', '/')
  globalThis.fetch = vi.fn(async (url: string, init?: unknown) => {
    if (!h.fetchImpl) throw new Error('no fetch mock')
    return h.fetchImpl(String(url), init)
  }) as typeof fetch
})
afterEach(() => {
  cleanup()
  delete (globalThis as { PasswordCredential?: unknown }).PasswordCredential
})

describe('login with one-time code, no password', () => {
  it('WhatsApp link prefills username, 8-digit code auto-submits and signs in', async () => {
    window.history.replaceState(null, '', '/?login=code&u=anava.klinger')
    h.fetchImpl = async (url, init) => {
      expect(url).toContain('/login-code/redeem')
      expect(JSON.parse((init as { body: string }).body))
        .toEqual({ email: 'anava@klinger.shoppinglist', code: '12345678' })
      return { ok: true, json: async () => ({ token: 'custom-123' }) }
    }
    render(<App />)
    expect(screen.getByLabelText('שם כניסה')).toHaveValue('anava.klinger')
    expect(screen.queryByLabelText('סיסמה')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('קוד כניסה'), { target: { value: '12345678' } })
    await waitFor(() => expect(h.customToken).toHaveBeenCalledWith({}, 'custom-123'))
  })

  it('private link prefills username and code, strips code from URL, waits for press', async () => {
    window.history.replaceState(null, '', '/?login=code&u=talmor.pinhas&c=12345678')
    let fetches = 0
    h.fetchImpl = async (url, init) => {
      fetches++
      expect(url).toContain('/login-code/redeem')
      expect(JSON.parse((init as { body: string }).body))
        .toEqual({ email: 'talmor@pinhas.shoppinglist', code: '12345678' })
      return { ok: true, json: async () => ({ token: 'custom-prefill' }) }
    }
    render(<App />)
    expect(screen.getByLabelText('שם כניסה')).toHaveValue('talmor.pinhas')
    expect(screen.getByLabelText('קוד כניסה')).toHaveValue('12345678')
    expect(window.location.search).not.toContain('c=')
    expect(window.location.href).not.toContain('12345678')
    expect(fetches).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: 'כניסה' }))
    await waitFor(() => expect(h.customToken).toHaveBeenCalledWith({}, 'custom-prefill'))
    expect(fetches).toBe(1)
  })

  it('used or expired prefilled code is rejected with a clear error', async () => {
    window.history.replaceState(null, '', '/?login=code&u=talmor.pinhas&c=11112222')
    h.fetchImpl = async () => ({ ok: false, status: 401, json: async () => ({ error: 'used_or_expired' }) })
    render(<App />)
    expect(screen.getByLabelText('קוד כניסה')).toHaveValue('11112222')
    fireEvent.click(screen.getByRole('button', { name: 'כניסה' }))
    await screen.findByText(/הקוד שגוי, פג או כבר נוצל/)
    expect(h.customToken).not.toHaveBeenCalled()
  })

  it('wrong code shows a clear error and does not sign in', async () => {
    h.fetchImpl = async () => ({ ok: false, status: 401, json: async () => ({ error: 'bad_code' }) })
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'כניסה עם קוד' }))
    fireEvent.change(screen.getByLabelText('שם כניסה'),
      { target: { value: 'anava.klinger' } })
    fireEvent.change(screen.getByLabelText('קוד כניסה'), { target: { value: '99999999' } })
    await screen.findByText(/הקוד שגוי, פג או כבר נוצל/)
    expect(h.customToken).not.toHaveBeenCalled()
  })
})

describe('display name and manager login code', () => {
  it('who-added shows the chosen display name, not the username', async () => {
    h.user = ADMIN
    render(<App />)
    await screen.findByText('חלב')
    expect(await screen.findByText('טלמור המלכה')).toBeInTheDocument()
  })

  it('user changes own display name; login username unchanged', async () => {
    h.user = ADMIN
    render(<App />)
    await screen.findByText('חלב')
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(await screen.findByRole('button', { name: /השם שלי/ }))
    fireEvent.change(await screen.findByLabelText('שם תצוגה'), { target: { value: 'אהוד הבוס' } })
    fireEvent.click(screen.getByRole('button', { name: 'שמירת שם' }))
    await screen.findByText(/השם עודכן/)
    expect(h.updateProfile).toHaveBeenCalledWith(ADMIN, { displayName: 'אהוד הבוס' })
    expect(h.ops).toContainEqual(['setDoc', { __doc: 'users/u1' }, {
      data: { displayName: 'אהוד הבוס', emailLower: 'ehud.pinhas2@gmail.com' },
      opts: { merge: true },
    }])
    expect(h.ops).toContainEqual(
      ['updateDoc', { __doc: 'households/h1/members/u1' }, { displayName: 'אהוד הבוס' }])
  })

  it('manager creates a login code for a person and sees it for WhatsApp', async () => {
    h.user = ADMIN
    h.fetchImpl = async (url, init) => {
      expect(url).toContain('/login-code/create')
      expect(JSON.parse((init as { body: string }).body))
        .toEqual({ email: 'talmor@pinhas.shoppinglist', householdId: 'h1' })
      return { ok: true, json: async () => ({ code: '87654321' }) }
    }
    render(<App />)
    await screen.findByText('חלב')
    fireEvent.click(screen.getByText('פעולות נוספות'))
    fireEvent.click(await screen.findByRole('button', { name: 'ניהול משקי בית' }))
    fireEvent.click(await screen.findByRole('button', { name: 'אנשים והזמנות' }))
    expect(await screen.findByText('טלמור המלכה')).toBeInTheDocument()
    const codeButtons = await screen.findAllByRole('button', { name: 'קוד כניסה' })
    fireEvent.click(codeButtons[1])
    expect(await screen.findByText('87654321')).toBeInTheDocument()
    expect(screen.getByText(/שולחים רק בפרטי לאדם עצמו/)).toBeInTheDocument()
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    fireEvent.click(screen.getByRole('button', { name: 'שליחה בוואטסאפ' }))
    const waUrl = String(openSpy.mock.calls[0][0])
    const text = decodeURIComponent(waUrl.split('text=')[1])
    expect(text).toContain('login=code&u=talmor.pinhas&c=87654321')
    expect(text).toContain('לא מעבירים את הקישור לאף אחד')
    openSpy.mockRestore()
  })
})

describe('sign out, sign in again, password backup', () => {
  it('sign out returns to code login; a fresh code signs in again', async () => {
    h.user = ADMIN
    h.customToken.mockImplementation(async () => { h.authCb?.(ADMIN) })
    h.fetchImpl = async () => ({ ok: true, json: async () => ({ token: 'custom-2' }) })
    render(<App />)
    await screen.findByText('חלב')
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(screen.getByRole('button', { name: 'יציאה' }))
    expect(await screen.findByLabelText('קוד כניסה')).toBeInTheDocument()
    expect(screen.getByLabelText('שם כניסה')).toHaveValue('ehud.pinhas2@gmail.com')
    fireEvent.change(screen.getByLabelText('קוד כניסה'), { target: { value: '55556666' } })
    await waitFor(() => expect(h.customToken).toHaveBeenCalledWith({}, 'custom-2'))
    expect(await screen.findByText('חלב')).toBeInTheDocument()
  })

  it('after code sign-in the app asks to choose a password, saving works', async () => {
    h.user = ADMIN
    h.customToken.mockImplementation(async () => { h.authCb?.(ADMIN) })
    h.fetchImpl = async () => ({ ok: true, json: async () => ({ token: 'custom-3' }) })
    render(<App />)
    await screen.findByText('חלב')
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(screen.getByRole('button', { name: 'יציאה' }))
    fireEvent.change(await screen.findByLabelText('קוד כניסה'), { target: { value: '55556666' } })
    expect(await screen.findByRole('dialog', { name: 'בחירת סיסמה' })).toBeInTheDocument()
    expect(screen.getByText(/בלי לבקש קוד מהמנהל/)).toBeInTheDocument()
    expect(document.querySelector('input[name="username"]'))
      .toHaveAttribute('autocomplete', 'username')
    expect(screen.getByLabelText('סיסמה חדשה (לפחות 6 תווים)'))
      .toHaveAttribute('name', 'new-password')
    expect(screen.getByLabelText('סיסמה חדשה (לפחות 6 תווים)'))
      .toHaveAttribute('autocomplete', 'new-password')
    fireEvent.change(screen.getByLabelText('סיסמה חדשה (לפחות 6 תווים)'),
      { target: { value: 'secret1' } })
    fireEvent.change(screen.getByLabelText('אימות סיסמה חדשה'),
      { target: { value: 'secret1' } })
    fireEvent.click(screen.getByRole('button', { name: 'שמירת סיסמה' }))
    await waitFor(() => expect(h.updatePasswordMock).toHaveBeenCalledWith(ADMIN, 'secret1'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'בחירת סיסמה' }))
      .not.toBeInTheDocument())
    expect(h.reauth).not.toHaveBeenCalled()
  })

  it('choosing a password can be skipped for later', async () => {
    h.user = ADMIN
    h.customToken.mockImplementation(async () => { h.authCb?.(ADMIN) })
    h.fetchImpl = async () => ({ ok: true, json: async () => ({ token: 'custom-4' }) })
    render(<App />)
    await screen.findByText('חלב')
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(screen.getByRole('button', { name: 'יציאה' }))
    fireEvent.change(await screen.findByLabelText('קוד כניסה'), { target: { value: '55556666' } })
    expect(await screen.findByRole('dialog', { name: 'בחירת סיסמה' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'אחר כך' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'בחירת סיסמה' }))
      .not.toBeInTheDocument())
    expect(await screen.findByText('חלב')).toBeInTheDocument()
  })

  it('code user sets a backup password without a current password', async () => {
    h.user = ADMIN
    render(<App />)
    await screen.findByText('חלב')
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'שינוי הסיסמה שלי' }))
    fireEvent.change(await screen.findByLabelText('סיסמה חדשה (לפחות 6 תווים)'),
      { target: { value: 'secret1' } })
    fireEvent.change(screen.getByLabelText('אימות סיסמה חדשה'),
      { target: { value: 'secret1' } })
    fireEvent.click(screen.getByRole('button', { name: 'שמירת סיסמה חדשה' }))
    await screen.findByText('הסיסמה הוחלפה')
    expect(h.reauth).not.toHaveBeenCalled()
    expect(h.updatePasswordMock).toHaveBeenCalledWith(ADMIN, 'secret1')
  })

  it('failed invite lookup says so, with clean username, not "no invite"', async () => {
    // fridkovski.roey signed in, a pending invite exists, but the
    // collection-group invite query failed (missing Firestore index).
    h.user = {
      uid: 'u-frid', email: 'fridkovski@roey.shoppinglist', displayName: '',
      getIdToken: async () => 'token',
    }
    h.noMembership = true
    h.inviteQueryFails = true
    render(<App />)
    expect(await screen.findByText(/בדיקת ההזמנה נכשלה/)).toBeInTheDocument()
    expect(screen.getByText('fridkovski.roey')).toBeInTheDocument()
    expect(screen.queryByText(/shoppinglist/)).not.toBeInTheDocument()
    expect(screen.queryByText(/אין עדיין גישה/)).not.toBeInTheDocument()
  })

  it('password login still works as backup', async () => {
    const store = vi.fn(async (_cred: unknown) => null)
    class FakePasswordCredential { constructor(public data: unknown) {} }
    ;(globalThis as { PasswordCredential?: unknown }).PasswordCredential = FakePasswordCredential
    Object.defineProperty(navigator, 'credentials', {
      configurable: true, value: { store },
    })
    render(<App />)
    expect(screen.getByLabelText('שם כניסה')).toHaveAttribute('name', 'username')
    expect(screen.getByLabelText('שם כניסה')).toHaveAttribute('autocomplete', 'username')
    expect(screen.getByLabelText('סיסמה')).toHaveAttribute('name', 'password')
    expect(screen.getByLabelText('סיסמה')).toHaveAttribute('autocomplete', 'current-password')
    fireEvent.change(screen.getByLabelText('שם כניסה'),
      { target: { value: 'talmor@pinhas.shoppinglist' } })
    fireEvent.change(screen.getByLabelText('סיסמה'), { target: { value: 'secret1' } })
    fireEvent.click(screen.getByRole('button', { name: 'כניסה' }))
    await waitFor(() => expect(h.passwordLogin)
      .toHaveBeenCalledWith({}, 'talmor@pinhas.shoppinglist', 'secret1'))
    await waitFor(() => expect(store).toHaveBeenCalledTimes(1))
    expect((store.mock.calls[0][0] as unknown as FakePasswordCredential).data).toEqual({
      id: 'talmor@pinhas.shoppinglist', password: 'secret1',
      name: 'talmor@pinhas.shoppinglist',
    })
  })
})

import { resolveLoginEmail, displayUsername } from '../../shared/model'
describe('שם כניסה שם פרטי ומשפחה', () => {
  it('talmor.pinhas maps to existing account, ehud.pinhas to real email', () => {
    expect(resolveLoginEmail('talmor.pinhas')).toBe('talmor@pinhas.shoppinglist')
    expect(resolveLoginEmail('anava.klinger')).toBe('anava@klinger.shoppinglist')
    expect(resolveLoginEmail('fridkovski.roey')).toBe('fridkovski@roey.shoppinglist')
    expect(displayUsername('fridkovski@roey.shoppinglist')).toBe('fridkovski.roey')
    expect(resolveLoginEmail('ehud.pinhas')).toBe('ehud.pinhas2@gmail.com')
    expect(resolveLoginEmail('ehud.pinhas2@gmail.com')).toBe('ehud.pinhas2@gmail.com')
    expect(displayUsername('talmor@pinhas.shoppinglist')).toBe('talmor.pinhas')
    expect(displayUsername('ehud.pinhas2@gmail.com')).toBe('ehud.pinhas')
  })
})

describe('שכחתי סיסמה', () => {
  it('fake username asks Worker to send to verified real email, else manager code', async () => {
    const calls: [string, unknown][] = []
    h.fetchImpl = async (url, init) => {
      calls.push([url, JSON.parse((init as { body: string }).body)])
      return { ok: true, json: async () => ({ ok: true }) }
    }
    render(<App />)
    fireEvent.change(screen.getByLabelText('שם כניסה'),
      { target: { value: 'talmor.pinhas' } })
    fireEvent.click(screen.getByRole('button', { name: 'שכחתי סיסמה' }))
    expect(await screen.findByText(/אם הוספתם אימייל אמיתי/)).toBeInTheDocument()
    expect(screen.getByText(/בקשו קוד כניסה מהמנהל/)).toBeInTheDocument()
    expect(calls[0][0]).toContain('/forgot-password')
    expect(calls[0][1]).toEqual({ email: 'talmor@pinhas.shoppinglist' })
    expect(h.sendReset).not.toHaveBeenCalled()
  })

  it('full fake address typed out also goes through the Worker', async () => {
    h.fetchImpl = async () => ({ ok: true, json: async () => ({ ok: true }) })
    render(<App />)
    fireEvent.change(screen.getByLabelText('שם כניסה'),
      { target: { value: 'talmor@pinhas.shoppinglist' } })
    fireEvent.click(screen.getByRole('button', { name: 'שכחתי סיסמה' }))
    expect(await screen.findByText(/בקשו קוד כניסה מהמנהל/)).toBeInTheDocument()
    expect(h.sendReset).not.toHaveBeenCalled()
  })

  it('real email alias ehud.pinhas sends reset link to the real mailbox', async () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText('שם כניסה'),
      { target: { value: 'ehud.pinhas' } })
    fireEvent.click(screen.getByRole('button', { name: 'שכחתי סיסמה' }))
    expect(await screen.findByText(/נשלח אליו קישור לאיפוס/)).toBeInTheDocument()
    expect(h.sendReset).toHaveBeenCalledWith({}, 'ehud.pinhas2@gmail.com')
  })

  it('typed real email sends reset link to that address', async () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText('שם כניסה'),
      { target: { value: 'someone@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'שכחתי סיסמה' }))
    expect(await screen.findByText(/נשלח אליו קישור לאיפוס/)).toBeInTheDocument()
    expect(h.sendReset).toHaveBeenCalledWith({}, 'someone@example.com')
  })

  it('personal area: adding a real email registers mapping and sends verification', async () => {
    h.user = { uid: 'u9', email: 'talmor@pinhas.shoppinglist',
      displayName: 'טלמור', getIdToken: async () => 'tok9' }
    const calls: [string, unknown, unknown][] = []
    h.fetchImpl = async (url, init) => {
      const i = init as { body: string; headers: Record<string, string> }
      calls.push([url, JSON.parse(i.body), i.headers])
      return { ok: true, json: async () => ({ ok: true }) }
    }
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(screen.getByRole('button', { name: /אימייל אמיתי לאיפוס/ }))
    expect(await screen.findByText(/רשותי בלבד/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('אימייל אמיתי'),
      { target: { value: 'talmor@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'שליחת אימות' }))
    await waitFor(() => expect(h.verifyEmail).toHaveBeenCalled())
    expect(calls[0][0]).toContain('/recovery-email/register')
    expect(calls[0][1]).toEqual({ realEmail: 'talmor@example.com' })
    expect((calls[0][2] as Record<string, string>).authorization).toBe('Bearer tok9')
    expect((h.verifyEmail.mock.calls[0] as unknown[])[1]).toBe('talmor@example.com')
  })
})
