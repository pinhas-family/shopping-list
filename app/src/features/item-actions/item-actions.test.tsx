// Delete-permission behaviour (Ehud, 2026-12-25): each person deletes
// only their own item; a manager deletes any item in their household.
// Mocked Firestore/Auth only — no network and no family data.
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({
  ops: [] as [string, unknown, unknown][],
  counter: 0,
  manager: false,
  items: [] as Record<string, unknown>[],
}))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => {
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
      if (ref.__doc === 'households/h1') {
        return { exists: () => true, data: () => ({ name: 'משפחת פנחס' }) }
      }
      if (ref.__doc.endsWith('/lists/main')) {
        return { exists: () => true, data: () => ({ name: 'הרשימה הראשית' }) }
      }
      return { exists: () => false, data: () => ({}) }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string }) => {
      if (target.__col === 'group:members') return { docs: [{
        ref: { parent: { parent: { id: 'h1' } } },
        data: () => ({ role: 'member', active: true }),
      }] }
      return { docs: [] }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      if (target.__doc?.startsWith('admins/')) {
        cb({ exists: () => h.manager, data: () => ({ active: h.manager }) })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
      } else if (target.__col?.endsWith('/lists')) {
        cb({ docs: [snapDoc('main', { name: 'הרשימה הראשית', createdAt: 1 })] })
      } else if (target.__col?.endsWith('/purchases')) {
        cb({ docs: [] })
      } else if (target.__col?.endsWith('/items')) {
        cb({ docs: h.items.map((i) => snapDoc(String(i.id), i)) })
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
        get: async (ref: { __doc: string }) => {
          const id = ref.__doc.split('/').pop()
          const item = h.items.find((i) => i.id === id)
          return { exists: () => Boolean(item), ref, data: () => item || {} }
        },
        set: (ref: unknown, data: unknown) => h.ops.push(['tx.set', ref, data]),
        delete: (ref: unknown) => h.ops.push(['tx.delete', ref, null]),
      })
    },
  }
})

import App from '../../App'

const baseItems = () => [
  { id: 'mine1', text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main',
    createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 1 },
  { id: 'other1', text: 'גבינה', done: false, cat: 'מוצרי חלב', listId: 'main',
    createdBy: 'ehud@pinhas.shoppinglist', createdByUid: 'u2', createdAt: 2 },
  { id: 'mineDone', text: 'לחם', done: true, cat: 'לחם ומאפים', listId: 'main',
    createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: 3 },
  { id: 'otherDone', text: 'ביצים', done: true, cat: 'מוצרי חלב', listId: 'main',
    createdBy: 'ehud@pinhas.shoppinglist', createdByUid: 'u2', createdAt: 4 },
]

async function renderReady() {
  render(<App />)
  await screen.findByText('חלב')
  await screen.findByText('גבינה')
}

const rowOf = (name: string) =>
  screen.getByRole('button', { name: `כרטיס פריט ${name}` }).closest('li') as HTMLElement

describe('הרשאת מחיקה', () => {
  beforeEach(() => {
    h.ops.length = 0
    h.counter = 0
    h.manager = false
    h.items = baseItems()
    localStorage.clear()
  })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it('משתמש רגיל מוחק את שלו, של אחר נעול עם הסבר', async () => {
    await renderReady()
    const mine = rowOf('חלב')
    const other = rowOf('גבינה')
    expect(within(other).getByRole('button', { name: 'מחיקה רק למי שהוסיף' }))
      .toBeDisabled()
    expect(within(other).getByText('רק מי שהוסיף יכול למחוק')).toBeInTheDocument()
    expect(within(other).queryByRole('button', { name: 'מחק' })).not.toBeInTheDocument()

    vi.useFakeTimers()
    fireEvent.click(within(mine).getByRole('button', { name: 'מחק' }))
    const undo = within(mine).getByRole('button',
      { name: 'בטל מחיקה, נמחק בעוד 5 שניות' })
    expect(undo).toHaveTextContent('5')
    expect(undo).not.toHaveTextContent('ביטול')
    const icon = within(undo).getByTestId('delete-undo-icon')
    expect(icon).toBeInTheDocument()
    expect(icon).toHaveAttribute('data-icon', 'cancel-undo')
    expect(icon.querySelectorAll('path')).toHaveLength(2)
    expect(h.ops).toEqual([])
    act(() => { vi.advanceTimersByTime(5000) })
    expect(screen.getByText('הפריט הוסר')).toBeInTheDocument()
    expect(h.ops).toContainEqual(['updateDoc',
      { __doc: 'households/h1/items/mine1' },
      expect.objectContaining({ deleted: true, deletedBy: 'talmor@pinhas.shoppinglist' })])
  })

  it('ספירת מחיקה מתקדמת, ביטול עוצר וסיום מוחק', async () => {
    await renderReady()
    vi.useFakeTimers()
    const mine = rowOf('חלב')

    fireEvent.click(within(mine).getByRole('button', { name: 'מחק' }))
    expect(within(mine).getByRole('button',
      { name: 'בטל מחיקה, נמחק בעוד 5 שניות' })).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(within(mine).getByRole('button',
      { name: 'בטל מחיקה, נמחק בעוד 4 שניות' })).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(2000) })
    fireEvent.click(within(mine).getByRole('button',
      { name: 'בטל מחיקה, נמחק בעוד 2 שניות' }))
    act(() => { vi.advanceTimersByTime(10000) })
    expect(h.ops).toEqual([])
    expect(within(mine).getByRole('button', { name: 'מחק' })).toBeInTheDocument()

    fireEvent.click(within(mine).getByRole('button', { name: 'מחק' }))
    act(() => { vi.advanceTimersByTime(4000) })
    expect(within(mine).getByRole('button',
      { name: 'בטל מחיקה, נמחק בעוד 1 שניות' })).toBeInTheDocument()
    expect(h.ops).toEqual([])
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.getByText('הפריט הוסר')).toBeInTheDocument()
    expect(h.ops).toContainEqual(['updateDoc',
      { __doc: 'households/h1/items/mine1' },
      expect.objectContaining({ deleted: true })])
  })

  it('ביטול המחיקה לא מזיז את הכמות: אותו רוחב כמו האיקס וגובה 28', () => {
    const css = readFileSync(join(process.cwd(), 'src/shared/styles.css'), 'utf8')
    expect(css).toMatch(/\.check\{width:44px;height:44px/)
    expect(css).toMatch(/\.qty\{[^}]*height:28px/)
    expect(css).toMatch(/\.qty button\{width:24px;height:28px/)
    expect(css).toMatch(/\.del\{[^}]*width:44px;min-width:44px;min-height:44px[^}]*max-width:44px/)
    expect(css).toMatch(/\.del\.countdown\{[^}]*width:44px;height:28px;min-height:28px;min-width:44px;max-width:44px[^}]*overflow:visible/)
    expect(css).toMatch(/\.delete-undo-icon\{[^}]*flex:none;width:16px;height:16px/)
    expect(css).toMatch(/\.delete-seconds\{[^}]*flex:none;min-width:13px;width:13px;height:13px[^}]*font-size:9px/)
    // 360px row: icon (16) + gap (3) + seconds (13) + side padding (4)
    // fits inside the unchanged 44px button, so nothing is clipped and
    // the blue quantity control keeps its place and 28px height.
    expect(16 + 3 + 13 + 4).toBeLessThan(44)
  })

  it('שורת פריט נמוכה בלי בחירת קטגוריה, עם שם כמות מי הוסיף ומחיקה (#47)', async () => {
    await renderReady()
    const mine = rowOf('חלב')
    expect(within(mine).queryByLabelText('קטגוריה')).not.toBeInTheDocument()
    expect(within(mine).getByRole('button', { name: 'כרטיס פריט חלב' })).toBeInTheDocument()
    expect(within(mine).getByRole('button', { name: 'סמן כנקנה' })).toBeInTheDocument()
    expect(within(mine).getByRole('button', { name: 'הוסף כמות' })).toBeInTheDocument()
    expect(within(mine).getByRole('button', { name: 'מחק' })).toBeInTheDocument()
    expect(within(mine).getByText(/טלמור/)).toBeInTheDocument()
    const css = readFileSync(join(process.cwd(), 'src/shared/styles.css'), 'utf8')
    expect(css).toMatch(/\.item\{[^}]*padding:6px 3px;min-height:54px/)
    expect(css).toMatch(/\.item-name-btn\{[^}]*min-height:26px/)
  })

  it('תאריך קטן ליד מי הכניס: היום, אתמול ותאריך קצר (#47)', async () => {
    const now = new Date()
    const at = (daysAgo: number) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 10)
      return { label: d.getDate() + '/' + (d.getMonth() + 1) +
        (d.getFullYear() === now.getFullYear() ? '' : '/' + d.getFullYear()),
        ts: d.getTime() }
    }
    const older = at(8)
    h.items = [
      { id: 'today1', text: 'חלב', done: false, cat: 'מוצרי חלב', listId: 'main',
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: at(0).ts },
      { id: 'yday1', text: 'גבינה', done: false, cat: 'מוצרי חלב', listId: 'main',
        createdBy: 'ehud@pinhas.shoppinglist', createdByUid: 'u2', createdAt: at(1).ts },
      { id: 'old1', text: 'ביצים', done: false, cat: 'מוצרי חלב', listId: 'main',
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1', createdAt: older.ts },
    ]
    render(<App />)
    await screen.findByText('חלב')
    expect(within(rowOf('חלב')).getByText('היום')).toBeInTheDocument()
    expect(within(rowOf('חלב')).getByText(/טלמור/)).toBeInTheDocument()
    expect(within(rowOf('גבינה')).getByText('אתמול')).toBeInTheDocument()
    expect(within(rowOf('ביצים')).getByText(older.label)).toBeInTheDocument()
    expect(within(rowOf('ביצים')).getByText(/טלמור/)).toBeInTheDocument()
  })

  it('מנהל חבר במשק הבית מוחק גם פריט של אחר', async () => {
    h.manager = true
    await renderReady()
    expect(screen.queryByRole('button', { name: 'מחיקה רק למי שהוסיף' }))
      .not.toBeInTheDocument()
    const other = rowOf('גבינה')
    vi.useFakeTimers()
    fireEvent.click(within(other).getByRole('button', { name: 'מחק' }))
    act(() => { vi.advanceTimersByTime(5000) })
    expect(screen.getByText('הפריט הוסר')).toBeInTheDocument()
    expect(h.ops).toContainEqual(['updateDoc',
      { __doc: 'households/h1/items/other1' },
      expect.objectContaining({ deleted: true })])
  })

  it('ניקוי נקנו מנקה רק את שלי ומשאיר של אחרים', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'ניקוי פריטים שנקנו' }))
    fireEvent.click(screen.getByRole('button', { name: /להסיר 2/ }))
    await screen.findByText(/נשארו 1 של אחרים/)
    const cleared = h.ops.filter(([op, , d]) =>
      op === 'batch.update' && (d as { deleted?: boolean }).deleted === true)
    expect(cleared).toEqual([['batch.update',
      { __doc: 'households/h1/items/mineDone' },
      expect.objectContaining({ deleted: true })]])
  })

  it('סיום קנייה עדיין מעביר את כל הנקנו להיסטוריה', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'סיום קנייה' }))
    fireEvent.click(await screen.findByRole('button', { name: 'שמירת קנייה (2)' }))
    await screen.findByText('הקנייה נשמרה בהיסטוריה')
    expect(h.ops).toContainEqual(['tx.delete',
      { __doc: 'households/h1/items/mineDone' }, null])
    expect(h.ops).toContainEqual(['tx.delete',
      { __doc: 'households/h1/items/otherDone' }, null])
    expect(h.ops.some(([op, , d]) => op === 'tx.set' &&
      (d as { kind?: string; count?: number }).kind === 'purchase' &&
      (d as { count?: number }).count === 2)).toBe(true)
  })
})
