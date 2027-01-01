// Full-screen tests: history, lists, actions, invites and management.
// Mocked Firestore/Auth/fetch only — no network and no family data.
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'

const h = vi.hoisted(() => ({ ops: [] as [string, unknown, unknown][], counter: 0 }))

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
      } else if (target.__col?.endsWith('/members')) {
        cb({ docs: [
          snapDoc('u9', { emailLower: 'talmor@pinhas.shoppinglist', active: true }),
        ] })
      } else if (target.__col?.endsWith('/invites')) {
        cb({ docs: [
          snapDoc('inv9', { emailLower: 'anava@klinger.shoppinglist', status: 'pending' }),
        ] })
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

describe('מסך מוכר כמו האפליקציה החיה', () => {
  beforeEach(() => {
    h.ops.length = 0; h.counter = 0; localStorage.clear()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.endsWith('/reset-link')
        ? { link: 'https://example.test/reset' } : { created: true },
    })))
  })
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('מבנה מוכר: קומבובוקס רשימות, פעולות נוספות בולט, בלי רשימות פרוסות', async () => {
    await renderReady()
    expect(screen.getAllByText('טלמור').length).toBeGreaterThan(0)
    const combo = screen.getByLabelText('בחירת רשימה')
    expect(combo).toHaveAttribute('data-value', 'main')
    expect(screen.getByText(/מעבר לרשימה אחרת/)).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.getByText(/פעולות נוספות/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'הרשימות שלי' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /האזור האישי שלי/ })).toBeInTheDocument()
    expect(screen.queryByLabelText('קטגוריה')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'כרטיס פריט חלב' }))
    fireEvent.click(await screen.findByLabelText('קטגוריה'))
    fireEvent.click(screen.getByRole('option', { name: 'אחר' }))
    fireEvent.click(screen.getByRole('button', { name: 'סגירה' }))
    expect(h.ops).toContainEqual(['updateDoc',
      { __doc: 'households/h1/items/milk1' }, { cat: 'אחר' }])
    expect(screen.queryByText('אדמין')).not.toBeInTheDocument()
    expect(screen.queryByText('בעלים')).not.toBeInTheDocument()
    expect(screen.queryByText('חבר')).not.toBeInTheDocument()
  })

  it('סיום קנייה שומר להיסטוריה ומוחק רק נקנו בטרנזקציה', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'סיום קנייה' }))
    expect(await screen.findByText(/רק הפריטים שסומנו כנקנו/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'שמירת קנייה (1)' }))
    await screen.findByText('הקנייה נשמרה בהיסטוריה')
    expect(h.ops).toContainEqual(['tx.set', { __doc: 'households/h1/purchases/new1' },
      expect.objectContaining({ kind: 'purchase', listId: 'main', count: 1 })])
    expect(h.ops).toContainEqual(['tx.delete', { __doc: 'households/h1/items/bread1' }, null])
  })

  it('היסטוריה עם העתקת קנייה ושחזור שהוסרו', async () => {
    await renderReady()
    expect(screen.getByText(/היסטוריית קניות \(1\)/)).toBeInTheDocument()
    expect(screen.getByText(/חלב ×2, לחם/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'העתק לרשימה' }))
    fireEvent.click(await screen.findByRole('button', { name: 'העתקה' }))
    await screen.findByText(/הפריטים נוספו לרשימה/)
    const created = h.ops.filter(([op]) => op === 'batch.set')
      .map(([, , data]) => (data as { text: string }).text)
    expect(created).toEqual(['חלב', 'לחם'])
    fireEvent.click(screen.getByText(/הוסרו לאחרונה/))
    fireEvent.click(screen.getByRole('button', { name: 'שחזר' }))
    await screen.findByText('שוחזר')
  })

  it('ניהול רשימות: יצירה, שינוי שם, ארכיון והחזרה', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'הרשימות' }))
    expect(await screen.findByText('בארכיון')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /רשימה חדשה/ }))
    fireEvent.change(await screen.findByLabelText('שם רשימה חדשה'), { target: { value: 'טיול' } })
    fireEvent.click(screen.getByRole('button', { name: 'יצירה' }))
    await screen.findByLabelText('פריטים לקנייה, אפשר בלי פסיקים')
    expect(h.ops).toContainEqual(['setDoc', { __doc: 'households/h1/lists/new1' },
      expect.objectContaining({ data: expect.objectContaining({ name: 'טיול', archived: false }) })])
    fireEvent.click(screen.getByRole('button', { name: 'הרשימות' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'שינוי שם' })[0])
    fireEvent.change(await screen.findByLabelText('שם חדש לרשימה'), { target: { value: 'ראשית חדשה' } })
    fireEvent.click(screen.getByRole('button', { name: 'שמירה' }))
    await screen.findByText('שם הרשימה נשמר')
    fireEvent.click(screen.getAllByRole('button', { name: 'העבר לארכיון' })[0])
    await screen.findByText('הרשימה הועברה לארכיון')
    fireEvent.click(screen.getAllByRole('button', { name: 'החזר לפעילה' })[0])
    await screen.findByText('הרשימה הוחזרה לפעילה')
  })

  it('פעולות: הזמנה ממתינה, התקנה, סיסמה ויציאה', async () => {
    await renderReady()
    expect(screen.getByText('הזמנות ממתינות')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'אישור הצטרפות' }))
    await screen.findByText('הצטרפת למשק הבית')
    expect(h.ops).toContainEqual(['batch.set', { __doc: 'households/h2/members/u1' },
      expect.objectContaining({ uid: 'u1', active: true })])
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'התקנת האפליקציה בטלפון' }))
    expect(await screen.findByText(/שלוש הנקודות/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'סגירה' }))
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(screen.getByRole('button', { name: 'שינוי הסיסמה שלי' }))
    expect(await screen.findByLabelText('סיסמה נוכחית')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ביטול' }))
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    expect(screen.getByRole('button', { name: 'יציאה' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'סגירת החלון' }))
    expect(screen.getByRole('button', { name: 'ניהול משקי בית' })).toBeInTheDocument()
  })

  it('ניהול משקי בית: אנשים, הזמנות, חשבון ואיפוס פרטי', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'ניהול משקי בית' }))
    expect(await screen.findByText('פתיחת משק בית חדש')).toBeInTheDocument()
    expect(screen.getByText(/רשימות של משקי בית אחרים לא נראות כאן/)).toBeInTheDocument()
    fireEvent.click((await screen.findAllByRole('button', { name: 'אנשים והזמנות' }))[0])
    expect(await screen.findByText('טלמור')).toBeInTheDocument()
    expect(screen.getByText('הזמנה ממתינה')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('anava'), { target: { value: 'dani' } })
    fireEvent.change(screen.getByPlaceholderText('klinger'), { target: { value: 'levi' } })
    expect(screen.getByPlaceholderText('anava.klinger'))
      .toHaveValue('dani.levi')
    fireEvent.click(screen.getByRole('button', { name: 'יצירת חשבון והזמנה' }))
    await screen.findByText('החשבון נוצר וההזמנה ממתינה')
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/create-user'), expect.anything())
    fireEvent.click(screen.getAllByRole('button', { name: 'איפוס סיסמה' })[0])
    expect(await screen.findByLabelText('קישור לאיפוס סיסמה')).toHaveValue('https://example.test/reset')
    expect(screen.getByRole('button', { name: 'שליחה בוואטסאפ' })).toBeInTheDocument()
  })
})
