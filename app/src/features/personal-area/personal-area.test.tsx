// Personal area (Ehud, 2026-12-25): who is signed in + personal actions.
// Mocked Auth/Firestore, real behaviour through the UI.
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'

const h = vi.hoisted(() => ({
  ops: [] as [string, unknown, unknown][],
  user: null as null | Record<string, unknown>,
  authCb: null as null | ((u: unknown) => void),
  signOutMock: vi.fn(async () => { h.authCb?.(null) }),
  updateProfile: vi.fn(async () => {}),
  // Shared "cloud" users/{uid} docs: survives localStorage.clear(), like
  // moving from the website to the installed PWA on another storage area.
  cloudUsers: {} as Record<string, Record<string, unknown>>,
  userListeners: {} as Record<string, Set<(s: unknown) => void>>,
}))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => {
    h.authCb = cb
    cb(h.user)
    return () => {}
  },
  signInWithEmailAndPassword: vi.fn(async () => {}),
  signInWithCustomToken: vi.fn(async () => {}),
  updateProfile: h.updateProfile,
  signOut: h.signOutMock,
  EmailAuthProvider: { credential: vi.fn(() => ({})) },
  reauthenticateWithCredential: vi.fn(async () => {}),
  updatePassword: vi.fn(async () => {}),
  sendPasswordResetEmail: vi.fn(async () => {}),
  verifyPasswordResetCode: vi.fn(async () => ''),
  confirmPasswordReset: vi.fn(async () => {}),
}))
vi.mock('firebase/firestore', () => {
  const snapDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data })
  const userSnap = (path: string) => {
    const uid = path.slice('users/'.length)
    const data = h.cloudUsers[uid]
    return { exists: () => Boolean(data), data: () => data ?? {} }
  }
  const writeUser = (path: string, data: Record<string, unknown>) => {
    const uid = path.slice('users/'.length)
    h.cloudUsers[uid] = { ...(h.cloudUsers[uid] ?? {}), ...data }
    h.userListeners[path]?.forEach((cb) => cb(userSnap(path)))
  }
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
      if (ref.__doc.startsWith('users/')) return userSnap(ref.__doc)
      if (ref.__doc.endsWith('/lists/main')) return { exists: () => true, data: () => ({ name: 'הרשימה הראשית' }) }
      return { exists: () => false, data: () => ({}) }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string }) => {
      const col = target.__col
      if (col === 'group:members') return { docs: [{
        ref: { parent: { parent: { id: 'h1' } } },
        data: () => ({ role: 'member', active: true }),
      }] }
      if (col.endsWith('/members')) return { docs: [
        snapDoc('u1', { emailLower: 'ehud.pinhas2@gmail.com', active: true, displayName: 'אהוד' }),
        snapDoc('u2', { emailLower: 'talmor@pinhas.shoppinglist', active: true, displayName: 'טלמור' }),
      ] }
      return { docs: [] }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      if (target.__doc?.startsWith('users/')) {
        const path = target.__doc
        if (!h.userListeners[path]) h.userListeners[path] = new Set()
        h.userListeners[path].add(cb)
        cb(userSnap(path))
        return () => { h.userListeners[path]?.delete(cb) }
      } else if (target.__doc?.startsWith('admins/')) {
        const mgr = true && target.__doc === 'admins/u1'
        cb({ exists: () => mgr, data: () => ({ active: mgr }) })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
      } else if (target.__col?.endsWith('/lists')) {
        cb({ docs: [snapDoc('main', { name: 'הרשימה הראשית', createdAt: 1 })] })
      } else if (target.__col?.endsWith('/items')) {
        cb({ docs: [snapDoc('milk1', {
          text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main',
          createdBy: 'talmor@pinhas.shoppinglist',
        })] })
      } else if (target.__col?.endsWith('/purchases')) {
        cb({ docs: [] })
      }
      return () => {}
    },
    writeBatch: () => ({ update: vi.fn(), set: vi.fn(), delete: vi.fn(), commit: async () => {} }),
    updateDoc: async (ref: unknown, data: unknown) => { if (!(data && typeof data === 'object' && 'lastSeenAt' in data)) h.ops.push(['updateDoc', ref, data]) },
    setDoc: async (ref: { __doc?: string }, data: Record<string, unknown>, opts?: unknown) => {
      h.ops.push(['setDoc', ref, { data, opts }])
      if (ref.__doc?.startsWith('users/')) writeUser(ref.__doc, data)
    },
    deleteField: () => '__DELETE__',
    serverTimestamp: () => '__TS__',
    runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<void>) => {
      await fn({
        get: async (ref: { __doc: string }) => userSnap(ref.__doc),
        set: (ref: { __doc: string }, data: Record<string, unknown>) => {
          h.ops.push(['txSet', ref, data])
          if (ref.__doc.startsWith('users/')) writeUser(ref.__doc, data)
        },
      })
    },
  }
})

import App from '../../App'

const EHUD = {
  uid: 'u1', email: 'ehud.pinhas2@gmail.com', displayName: 'אהוד',
  getIdToken: async () => 'token',
}
const TALMOR = {
  uid: 'u2', email: 'talmor@pinhas.shoppinglist', displayName: 'טלמור',
  getIdToken: async () => 'token',
}

beforeEach(() => {
  h.ops = []
  h.cloudUsers = {
    u1: { displayName: 'אהוד' },
    u2: { displayName: 'טלמור' },
  }
  h.userListeners = {}
  h.user = null
  h.signOutMock.mockClear()
  h.updateProfile.mockClear()
  window.history.replaceState(null, '', '/')
  localStorage.clear()
  delete document.documentElement.dataset.theme
  delete document.documentElement.dataset.textSize
  document.documentElement.removeAttribute('style')
  document.body.removeAttribute('style')
  document.head.querySelectorAll('meta[name="theme-color"]')
    .forEach((meta) => meta.remove())
})
afterEach(() => cleanup())

describe('אזור אישי', () => {
  it('כפתור עם שם פותח מסך אישי: מי מחובר, שם כניסה, משק הבית שלי', async () => {
    h.user = EHUD
    render(<App />)
    await screen.findByText('חלב')
    const btn = await screen.findByRole('button', { name: /האזור האישי שלי, מחובר כאהוד/ })
    expect(btn).toHaveTextContent('אהוד')
    fireEvent.click(btn)
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('האזור האישי שלי')
    expect(dialog).toHaveTextContent('מחובר עכשיו')
    expect(dialog).toHaveTextContent('אהוד')
    expect(dialog).toHaveTextContent('שם כניסה:')
    expect(dialog).toHaveTextContent('ehud.pinhas')
    expect(dialog).toHaveTextContent('משק הבית שלי: משפחת פנחס')
    expect(screen.getByRole('button', { name: /ערכת נושא/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ערכת נושא ירוק' })).not.toBeInTheDocument()
    for (const name of [/השם שלי/, 'שינוי הסיסמה שלי', 'התקנת האפליקציה בטלפון', 'יציאה']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    // personal actions no longer sit in the general ••• menu
    const menu = document.querySelector('.shop-menu')!
    expect(menu).not.toHaveTextContent('השם שלי')
    expect(menu).not.toHaveTextContent('שינוי הסיסמה שלי')
    expect(menu).not.toHaveTextContent('התקנת האפליקציה')
    fireEvent.click(screen.getByRole('button', { name: 'סגירת החלון' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(h.ops).toEqual([])
  })

  it('חלון האזור האישי מעל פעולות נוספות והרשימה, וכפתור ערכת נושא לחיץ ב־360px', async () => {
    h.user = EHUD
    render(<App />)
    await screen.findByText('חלב')
    fireEvent.click(await screen.findByRole('button', { name: /האזור האישי שלי/ }))

    const dialog = screen.getByRole('dialog', { name: 'האזור האישי שלי' })
    const overlay = dialog.parentElement!
    const themeButton = screen.getByRole('button', { name: /ערכת נושא/ })
    expect(overlay).toHaveClass('overlay')
    expect(dialog).toHaveClass('personal-popup')
    expect(dialog.contains(themeButton)).toBe(true)
    expect(themeButton).not.toBeDisabled()

    // JSDOM has no hit-testing/layout, so resolve the real CSS cascade:
    // the dialog layer must beat every positioned layer behind it. This
    // catches the regression where ••• פעולות נוספות (z-index 60) painted
    // and clicked above the personal dialog overlay (z-index 50).
    const css = readFileSync(join(process.cwd(), 'src/shared/styles.css'), 'utf8')
    const vars = Object.fromEntries(
      [...css.matchAll(/(--layer-[\w-]+):(\d+)/g)].map((m) => [m[1], Number(m[2])]))
    const effectiveZ = (selector: string) => {
      const declarations = css.split('}').flatMap((chunk) => {
        const open = chunk.lastIndexOf('{')
        if (open < 0) return []
        const ruleSelector = chunk.slice(0, open).trim().split('\n').at(-1)?.trim()
        if (ruleSelector !== selector) return []
        return [...chunk.slice(open + 1).matchAll(/z-index:([^;]+)/g)]
          .map((z) => z[1].trim())
      })
      const last = declarations.at(-1) ?? ''
      const variable = last.match(/var\((--layer-[\w-]+)\)/)?.[1]
      return variable ? vars[variable] : Number(last)
    }
    const dialogZ = effectiveZ('.overlay')
    for (const behind of ['.shop-tools', '.shop-actions', '.shop-menu', '.toast']) {
      expect(dialogZ, `${behind} must stay below the personal dialog`)
        .toBeGreaterThan(effectiveZ(behind))
    }
    expect(effectiveZ('.combo-overlay')).toBeGreaterThan(dialogZ)
    expect(css).toMatch(/\.overlay\{[^}]*position:fixed;inset:0[^}]*isolation:isolate/)
    expect(css).toMatch(/\.personal-popup\{[^}]*background:var\(--card\);pointer-events:auto/)
    // 360px phone: 14px overlay padding on each side leaves 332px; the
    // popup is fluid and its theme button is a full-width 52px target.
    expect(css).toMatch(/\.overlay\{background:var\(--overlay\)[^}]*padding:14px/)
    expect(css).toMatch(/\.personal-popup\{[^}]*width:min\(100%,440px\)/)
    expect(css).toMatch(/\.personal-actions button\{min-height:52px;width:100%/)
    expect(css).toMatch(/\.theme-open-btn\{[^}]*pointer-events:auto/)

    fireEvent.click(themeButton)
    expect(await screen.findByRole('dialog', { name: 'ערכת נושא' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'האזור האישי שלי' }))
      .not.toBeInTheDocument()
  })

  it('שינוי שם מהאזור האישי מעדכן את הכפתור ואת השם', async () => {
    h.user = EHUD
    render(<App />)
    await screen.findByText('חלב')
    fireEvent.click(await screen.findByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(screen.getByRole('button', { name: /השם שלי/ }))
    fireEvent.change(await screen.findByLabelText('שם תצוגה'), { target: { value: 'אהוד החדש' } })
    fireEvent.click(screen.getByRole('button', { name: 'שמירת שם' }))
    await screen.findByText(/השם עודכן/)
    expect(h.updateProfile).toHaveBeenCalledWith(EHUD, { displayName: 'אהוד החדש' })
    expect(await screen.findByRole('button',
      { name: /האזור האישי שלי, מחובר כאהוד החדש/ })).toBeInTheDocument()
  })

  it('יציאה מהאזור האישי חוזרת לכניסה בקוד', async () => {
    h.user = TALMOR
    render(<App />)
    await screen.findByText('חלב')
    fireEvent.click(await screen.findByRole('button', { name: /האזור האישי שלי, מחובר כטלמור/ }))
    fireEvent.click(screen.getByRole('button', { name: 'יציאה' }))
    await waitFor(() => expect(h.signOutMock).toHaveBeenCalled())
    expect(await screen.findByLabelText('קוד כניסה')).toBeInTheDocument()
  })

  it('משתמש רגיל רואה מי מחובר נכון ולא רואה ניהול משקי בית', async () => {
    h.user = TALMOR
    render(<App />)
    await screen.findByText('חלב')
    fireEvent.click(await screen.findByRole('button', { name: /האזור האישי שלי, מחובר כטלמור/ }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('טלמור')
    expect(dialog).toHaveTextContent('talmor.pinhas')
    expect(dialog).toHaveTextContent('משק הבית שלי: משפחת פנחס')
    expect(screen.queryByRole('button', { name: 'ניהול משקי בית' })).not.toBeInTheDocument()
    expect(document.querySelector('.shop-menu')).not.toHaveTextContent('ניהול משקי בית')
  })

  // Ehud, 2026-12-25: general actions must stay in ••• פעולות נוספות;
  // the personal area holds only personal actions.
  it('מנהל: כל הפעולות הכלליות ב••• כולל ניהול משקי בית', async () => {
    h.user = EHUD
    render(<App />)
    await screen.findByText('חלב')
    const details = document.querySelector('details.shop-actions') as HTMLDetailsElement
    fireEvent.click(details.querySelector('summary')!)
    expect(details.open).toBe(true)
    const menu = document.querySelector('.shop-menu')!
    expect([...menu.querySelectorAll('button')].map((b) => b.textContent?.trim()))
      .toEqual(['הרשימות שלי', 'ניהול משקי בית', "בקשת פיצ'ר",
        'סיום קנייה', 'ניקוי פריטים שנקנו'])
    // Ehud, 2026-12-27: sort lives only in the filter window, never here.
    expect(menu).not.toHaveTextContent('מיון')
    fireEvent.click(screen.getByRole('button', { name: 'ניהול משקי בית' }))
    expect(await screen.findByRole('heading', { name: 'ניהול משקי בית' }))
      .toBeInTheDocument()
  })

  it('משתמש רגיל: כל הפעולות הכלליות ב••• בלי ניהול משקי בית', async () => {
    h.user = TALMOR
    render(<App />)
    await screen.findByText('חלב')
    const details = document.querySelector('details.shop-actions') as HTMLDetailsElement
    fireEvent.click(details.querySelector('summary')!)
    const menu = document.querySelector('.shop-menu')!
    expect([...menu.querySelectorAll('button')].map((b) => b.textContent?.trim()))
      .toEqual(['הרשימות שלי', "בקשת פיצ'ר", 'סיום קנייה',
        'ניקוי פריטים שנקנו'])
    expect(menu).not.toHaveTextContent('מיון')
    expect(menu).not.toHaveTextContent('ניהול משקי בית')
    // The feature-request entry really opens the household discussion.
    fireEvent.click(screen.getByRole('button', { name: "בקשת פיצ'ר" }))
    expect(await screen.findByRole('dialog', { name: /בקשות פיצ'ר/ }))
      .toBeInTheDocument()
  })
})


describe('ערכת נושא במסך נפרד', () => {
  const openTheme = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(screen.getByRole('button', { name: /ערכת נושא/ }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('ערכות מוכנות')
    expect(dialog).toHaveTextContent('התאמה אישית')
    expect(dialog).toHaveTextContent('תצוגה חיה')
    expect(dialog).not.toHaveTextContent('מחובר עכשיו')
    return dialog
  }
  const savedSettings = (uid: string) =>
    JSON.parse(localStorage.getItem(`theme-settings:${uid}`) ?? 'null')

  it('כפתור באזור האישי פותח מסך נפרד, וביטול לא משנה כלום', async () => {
    h.user = EHUD
    render(<App />)
    await screen.findByText('חלב')
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('blue'))
    const dialog = await openTheme()
    for (const label of ['כחול', 'ירוק', 'סגול', 'כהה']) {
      expect(screen.getByRole('button', { name: `ערכת נושא ${label}` }))
        .toBeInTheDocument()
    }
    expect(screen.getByLabelText('בחירת צבע ראשי מותאם')).toBeInTheDocument()
    expect(screen.getByLabelText('בחירת צבע רקע מותאם')).toBeInTheDocument()
    for (const label of ['רגיל', 'גדול', 'גדול מאוד']) {
      expect(screen.getByRole('button', { name: `גודל טקסט ${label}` }))
        .toBeInTheDocument()
    }
    expect(dialog).toHaveTextContent('חלב')
    expect(screen.getByRole('button', { name: 'הוספה לרשימה' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'ערכת נושא ירוק' }))
    fireEvent.change(screen.getByLabelText('בחירת צבע ראשי מותאם'),
      { target: { value: '#be185d' } })
    fireEvent.change(screen.getByLabelText('בחירת צבע רקע מותאם'),
      { target: { value: '#fdf2f8' } })
    fireEvent.click(screen.getByRole('button', { name: 'גודל טקסט גדול מאוד' }))
    const preview = screen.getByTestId('theme-preview')
    expect(preview.style.getPropertyValue('--bg')).toBe('#fdf2f8')
    expect(preview.style.getPropertyValue('--text-scale')).toBe('1.25')
    // Draft only: the app and storage are still on the saved blue theme.
    expect(document.documentElement.dataset.theme).toBe('blue')
    expect(localStorage.getItem('theme-settings:u1')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'ביטול' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.documentElement.dataset.theme).toBe('blue')
    expect(localStorage.getItem('theme-settings:u1')).toBeNull()

    await openTheme()
    expect(screen.getByRole('button', { name: 'ערכת נושא כחול' }))
      .toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'גודל טקסט רגיל' }))
      .toHaveAttribute('aria-pressed', 'true')
  })

  it('שמירת ערכה וגודל טקסט נשמרת אחרי רענון', async () => {
    h.user = EHUD
    render(<App />)
    await screen.findByText('חלב')
    await openTheme()
    fireEvent.click(screen.getByRole('button', { name: 'ערכת נושא ירוק' }))
    fireEvent.click(screen.getByRole('button', { name: 'גודל טקסט גדול' }))
    fireEvent.click(screen.getByRole('button', { name: 'שמירת ערכת נושא' }))

    await screen.findByText('ערכת הנושא נשמרה')
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('green'))
    expect(document.documentElement.dataset.textSize).toBe('large')
    expect(document.documentElement.style.getPropertyValue('--text-scale')).toBe('1.12')
    expect(savedSettings('u1')).toEqual({
      preset: 'green', primary: '#147a43', background: '#f2f8f3', textSize: 'large',
    })

    cleanup()
    render(<App />)
    await screen.findByText('חלב')
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('green'))
    expect(document.documentElement.style.getPropertyValue('--text-scale')).toBe('1.12')
    await openTheme()
    expect(screen.getByRole('button', { name: 'ערכת נושא ירוק' }))
      .toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'גודל טקסט גדול' }))
      .toHaveAttribute('aria-pressed', 'true')
  })

  it('התאמה אישית נשמרת, איפוס חוזר לברירת מחדל, ומשתמש אחר לא יורש', async () => {
    h.user = EHUD
    render(<App />)
    await screen.findByText('חלב')
    await openTheme()
    fireEvent.click(screen.getByRole('button', { name: 'צבע ראשי #be185d' }))
    fireEvent.click(screen.getByRole('button', { name: 'צבע רקע #101722' }))
    fireEvent.click(screen.getByRole('button', { name: 'גודל טקסט גדול מאוד' }))
    const preview = screen.getByTestId('theme-preview')
    expect(preview.style.getPropertyValue('--bg')).toBe('#101722')
    expect(preview.style.getPropertyValue('--tx')).toBe('#f2f6fc')
    fireEvent.click(screen.getByRole('button', { name: 'שמירת ערכת נושא' }))

    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('custom'))
    expect(document.documentElement.style.getPropertyValue('--bg')).toBe('#101722')
    expect(document.documentElement.style.getPropertyValue('--tx')).toBe('#f2f6fc')
    expect(document.documentElement.style.getPropertyValue('--text-scale')).toBe('1.25')
    expect(savedSettings('u1')).toEqual({
      preset: 'custom', primary: '#be185d', background: '#101722', textSize: 'extra',
    })

    cleanup()
    render(<App />)
    await screen.findByText('חלב')
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('custom'))
    await openTheme()
    fireEvent.click(screen.getByRole('button', { name: 'חזרה לכחול הרגיל' }))
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('blue'))
    expect(document.documentElement.style.getPropertyValue('--bg')).toBe('')
    expect(document.documentElement.style.getPropertyValue('--text-scale')).toBe('1')
    expect(savedSettings('u1')).toEqual({
      preset: 'blue', primary: '#1f6fd0', background: '#f3f7fc', textSize: 'regular',
    })

    // Give Ehud a custom theme again; Talmor still starts from her own blue.
    await openTheme()
    fireEvent.click(screen.getByRole('button', { name: 'ערכת נושא סגול' }))
    fireEvent.click(screen.getByRole('button', { name: 'שמירת ערכת נושא' }))
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('purple'))
    cleanup()
    h.user = TALMOR
    render(<App />)
    await screen.findByText('חלב')
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('blue'))
    expect(document.documentElement.style.getPropertyValue('--text-scale')).toBe('1')
    await openTheme()
    expect(screen.getByRole('button', { name: 'ערכת נושא כחול' }))
      .toHaveAttribute('aria-pressed', 'true')
  })

  it('צבע סרגל הדפדפן עוקב אחרי הערכה וחוזר לכחול', async () => {
    // Simulate a stale green browser bar left in the document shell.
    const stale = document.createElement('meta')
    stale.setAttribute('name', 'theme-color')
    stale.setAttribute('content', '#147a43')
    document.head.appendChild(stale)
    const chromeColors = () => [...document.head
      .querySelectorAll('meta[name="theme-color"]')]
      .map((meta) => meta.getAttribute('content'))

    h.user = EHUD
    render(<App />)
    await screen.findByText('חלב')
    await waitFor(() => expect(chromeColors()).toEqual(['#1f6fd0']))
    expect(document.documentElement.style.backgroundColor).toBe('rgb(243, 247, 252)')

    await openTheme()
    fireEvent.click(screen.getByRole('button', { name: 'ערכת נושא ירוק' }))
    // Draft only: browser chrome stays blue until the user saves.
    expect(chromeColors()).toEqual(['#1f6fd0'])
    fireEvent.click(screen.getByRole('button', { name: 'שמירת ערכת נושא' }))
    await waitFor(() => expect(chromeColors()).toEqual(['#147a43']))
    expect(document.documentElement.style.backgroundColor).toBe('rgb(242, 248, 243)')
    expect(document.body.style.backgroundColor).toBe('rgb(242, 248, 243)')

    await openTheme()
    fireEvent.click(screen.getByRole('button', { name: 'חזרה לכחול הרגיל' }))
    await waitFor(() => expect(chromeColors()).toEqual(['#1f6fd0']))
    expect(document.documentElement.style.backgroundColor).toBe('rgb(243, 247, 252)')
  })

  it('כפתור חזרה לכחול הרגיל מאפס צבע מותאם מיד ונשמר', async () => {
    h.user = EHUD
    render(<App />)
    await screen.findByText('חלב')
    await openTheme()
    fireEvent.change(screen.getByLabelText('בחירת צבע ראשי מותאם'),
      { target: { value: '#be185d' } })
    fireEvent.click(screen.getByRole('button', { name: 'גודל טקסט גדול' }))
    fireEvent.click(screen.getByRole('button', { name: 'שמירת ערכת נושא' }))
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('custom'))
    expect(savedSettings('u1')).toMatchObject({ preset: 'custom', primary: '#be185d' })

    await openTheme()
    fireEvent.click(screen.getByRole('button', { name: 'חזרה לכחול הרגיל' }))
    // Applied and saved at once, with no extra save step.
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('blue'))
    expect(screen.queryByRole('dialog', { name: 'ערכת נושא' })).not.toBeInTheDocument()
    expect(savedSettings('u1')).toEqual({
      preset: 'blue', primary: '#1f6fd0', background: '#f3f7fc', textSize: 'regular',
    })

    cleanup()
    render(<App />)
    await screen.findByText('חלב')
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('blue'))
  })

  it('ערכה מהאתר נטענת באפליקציה המותקנת מאותו משתמש, ואחר לא יורש', async () => {
    h.user = EHUD
    render(<App />)
    await screen.findByText('חלב')
    await openTheme()
    fireEvent.click(screen.getByRole('button', { name: 'ערכת נושא סגול' }))
    fireEvent.click(screen.getByRole('button', { name: 'גודל טקסט גדול' }))
    fireEvent.click(screen.getByRole('button', { name: 'שמירת ערכת נושא' }))
    await waitFor(() => expect(h.cloudUsers.u1.themeSettings).toEqual({
      preset: 'purple', primary: '#6d3fc0', background: '#f6f3fc', textSize: 'large',
    }))

    // Installed PWA / another device: separate, empty localStorage.
    cleanup()
    localStorage.clear()
    delete document.documentElement.dataset.theme
    render(<App />)
    await screen.findByText('חלב')
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('purple'))
    expect(document.documentElement.dataset.textSize).toBe('large')
    expect(savedSettings('u1')).toEqual(h.cloudUsers.u1.themeSettings)

    // A different signed-in user keeps only their own cloud choice.
    cleanup()
    localStorage.clear()
    h.user = TALMOR
    render(<App />)
    await screen.findByText('חלב')
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('blue'))
    expect(h.cloudUsers.u2.themeSettings).toBeUndefined()
    expect(h.cloudUsers.u1.themeSettings).toMatchObject({ preset: 'purple' })
  })

  it('בחירה ישנה רק באתר מועברת לענן בלי לדרוס בחירת ענן', async () => {
    localStorage.setItem('theme-settings:u1', JSON.stringify({
      preset: 'green', primary: '#147a43', background: '#f2f8f3', textSize: 'regular',
    }))
    h.user = EHUD
    render(<App />)
    await screen.findByText('חלב')
    await waitFor(() => expect(h.cloudUsers.u1.themeSettings).toMatchObject({
      preset: 'green',
    }))

    cleanup()
    localStorage.clear()
    render(<App />)
    await screen.findByText('חלב')
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('green'))
  })

  it('גודל הטקסט חל על פריטים וכפתורים, והערכות קריאות', () => {
    const css = readFileSync(join(process.cwd(), 'src/shared/styles.css'), 'utf8')
    for (const theme of ['green', 'purple', 'dark']) {
      const block = css.match(new RegExp(
        `:root\\[data-theme="${theme}"\\]\\{([^}]*)\\}`))?.[1] ?? ''
      expect(block).toContain('--g:')
      expect(block).toContain('--bg:')
      expect(block).toContain('--tx:')
      expect(block).toContain('--on-primary:')
    }
    expect(css).toMatch(/\.item-name\{[^}]*font-size:calc\(17px \* var\(--text-scale\)\)/)
    expect(css).toMatch(/\.primary\{[^}]*font-size:calc\(16px \* var\(--text-scale\)\)/)
    expect(css).toMatch(/\.theme-preview-item-text strong\{[^}]*font-size:calc\(17px/)
    expect(css).toMatch(/\.theme-preview-button\{[^}]*background:var\(--g\)/)
  })
})
