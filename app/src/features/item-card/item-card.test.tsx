// Item card (Ehud, 2026-12-25; category moved here 2026-12-28, #47).
// Mocked Auth/Firestore, real behaviour through the UI.
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'

const at = (iso: string) => ({
  seconds: Math.floor(new Date(iso).getTime() / 1000),
  toDate: () => new Date(iso),
})

const h = vi.hoisted(() => ({
  ops: [] as [string, unknown, unknown][],
  snapshotPaths: [] as string[],
  user: {
    uid: 'u1', email: 'ehud.pinhas2@gmail.com', displayName: 'אהוד',
    getIdToken: async () => 'token',
  } as Record<string, unknown>,
}))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => {
    cb(h.user)
    return () => {}
  },
  signInWithEmailAndPassword: vi.fn(async () => {}),
  signInWithCustomToken: vi.fn(async () => {}),
  updateProfile: vi.fn(async () => {}),
  signOut: vi.fn(async () => {}),
  EmailAuthProvider: { credential: vi.fn(() => ({})) },
  reauthenticateWithCredential: vi.fn(async () => {}),
  updatePassword: vi.fn(async () => {}),
  sendPasswordResetEmail: vi.fn(async () => {}),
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
      if (ref.__doc === 'users/u1') return { exists: () => true, data: () => ({ displayName: 'אהוד' }) }
      if (ref.__doc.endsWith('/lists/main')) return { exists: () => true, data: () => ({ name: 'הרשימה הראשית' }) }
      return { exists: () => false, data: () => ({}) }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string }) => {
      if (target.__col === 'group:members') return { docs: [{
        ref: { parent: { parent: { id: 'h1' } } },
        data: () => ({ role: 'member', active: true }),
      }] }
      if (target.__col.endsWith('/members')) return { docs: [
        snapDoc('u1', { emailLower: 'ehud.pinhas2@gmail.com', active: true, displayName: 'אהוד' }),
        snapDoc('u2', { emailLower: 'talmor@pinhas.shoppinglist', active: true, displayName: 'טלמור' }),
      ] }
      return { docs: [] }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      h.snapshotPaths.push(target.__col || target.__doc || '')
      if (target.__doc?.startsWith('admins/')) {
        cb({ exists: () => true, data: () => ({ active: true }) })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: [] }) })
      } else if (target.__col?.endsWith('/lists')) {
        cb({ docs: [snapDoc('main', { name: 'הרשימה הראשית', createdAt: 1 })] })
      } else if (target.__col?.endsWith('/items')) {
        cb({ docs: [
          snapDoc('milk1', {
            text: 'חלב', done: false, qty: 2, cat: 'מוצרי חלב', listId: 'main',
            createdBy: 'talmor@pinhas.shoppinglist',
            createdAt: at('2026-12-24T09:00:00'),
          }),
          snapDoc('cheese1', {
            text: 'גבינה לבנה', done: false, qty: 1, cat: 'מוצרי חלב', listId: 'main',
            createdBy: 'ehud.pinhas2@gmail.com',
            createdAt: at('2026-12-25T08:00:00'),
          }),
        ] })
      } else if (target.__col?.endsWith('/purchases')) {
        cb({ docs: [
          snapDoc('p-old', {
            kind: 'purchase', listId: 'shabbat', listName: 'קניות לשבת',
            by: 'talmor@pinhas.shoppinglist', createdAt: at('2026-12-20T10:00:00'),
            items: [
              { id: 'old-milk', text: 'חלב', qty: 2 },
              { id: 'old-milk-2', text: 'חָלָב', qty: 1 },
            ],
          }),
          snapDoc('p-new', {
            kind: 'purchase', listId: 'main', listName: 'הרשימה הראשית',
            by: 'ehud.pinhas2@gmail.com', createdAt: at('2026-12-23T18:00:00'),
            items: [
              { id: 'new-milk', text: 'חלב', qty: 3 },
              { id: 'new-bread', text: 'לחם', qty: 4 },
            ],
          }),
          snapDoc('p-other', {
            kind: 'purchase', listId: 'main', listName: 'הרשימה הראשית',
            by: 'ehud.pinhas2@gmail.com', createdAt: at('2026-12-24T18:00:00'),
            items: [{ id: 'protein', text: 'חלבון', qty: 10 }],
          }),
        ] })
      }
      return () => {}
    },
    writeBatch: () => ({ update: vi.fn(), set: vi.fn(), delete: vi.fn(), commit: async () => {} }),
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

beforeEach(() => {
  h.ops = []
  h.snapshotPaths = []
  window.history.replaceState(null, '', '/')
  localStorage.clear()
  delete document.documentElement.dataset.theme
  document.documentElement.removeAttribute('style')
})
afterEach(() => cleanup())

describe('כרטיס פריט', () => {
  it('לחיצה על שם הפריט פותחת כרטיס עם נתונים והיסטוריה נכונים', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'כרטיס פריט חלב' }))

    const dialog = await screen.findByRole('dialog', { name: 'כרטיס פריט: חלב' })
    expect(dialog).toHaveTextContent('קטגוריה')
    expect(dialog).toHaveTextContent('מוצרי חלב')
    expect(dialog).toHaveTextContent('כמות נוכחית')
    expect(dialog).toHaveTextContent('מי הוסיף')
    expect(dialog).toHaveTextContent('טלמור')
    expect(dialog).toHaveTextContent('מתי נוסף')
    expect(dialog).toHaveTextContent(/24[./]12[./]2026/)
    expect(dialog).toHaveTextContent('כמות כוללת שנקנתה')
    // 3 in the latest purchase + 2 + 1 (niqqud variant) before = 6.
    // Bread and חלבון in the same purchases must not count.
    expect(dialog).toHaveTextContent('6')
    expect(dialog).not.toHaveTextContent('10')
    expect(dialog).toHaveTextContent('קנייה אחרונה')
    expect(dialog).toHaveTextContent(/23[./]12[./]2026/)
    expect(dialog).toHaveTextContent('היסטוריית קניות')
    expect(dialog).toHaveTextContent(/20[./]12[./]2026/)
    expect(dialog).toHaveTextContent('קניות לשבת')
    expect(dialog).toHaveTextContent('×3')

    // Only category is changed here (#47); no edit form or save action.
    expect(dialog.querySelector('input, select, textarea')).toBeNull()
    expect(screen.getByLabelText('קטגוריה')).toHaveAttribute('data-value', 'מוצרי חלב')
    expect(screen.queryByRole('button', { name: /עריכה|שמירה/ })).not.toBeInTheDocument()
    expect(h.ops).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'סגירה' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('פריט בלי היסטוריה מציג מצב ריק ברור ונסגר ב־Esc ובלחיצה בחוץ', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'כרטיס פריט גבינה לבנה' }))
    const dialog = screen.getByRole('dialog', { name: 'כרטיס פריט: גבינה לבנה' })
    expect(dialog).toHaveTextContent('כמות כוללת שנקנתה')
    expect(dialog).toHaveTextContent('0')
    expect(dialog).toHaveTextContent('קנייה אחרונה')
    expect(dialog).toHaveTextContent('אין עדיין')
    expect(dialog).toHaveTextContent('עוד אין קניות של הפריט הזה')

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'כרטיס פריט גבינה לבנה' }))
    const reopened = screen.getByRole('dialog', { name: 'כרטיס פריט: גבינה לבנה' })
    fireEvent.click(reopened.parentElement!)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(h.ops).toEqual([])
  })

  it('הכרטיס מעל פעולות נוספות, נגיש ב־360px, וקורא רק את משק הבית שלי', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'כרטיס פריט חלב' }))
    const dialog = screen.getByRole('dialog', { name: 'כרטיס פריט: חלב' })
    const overlay = dialog.parentElement!
    expect(overlay).toHaveClass('overlay')
    expect(overlay).toHaveClass('item-card-overlay')
    expect(dialog).toHaveClass('item-card-popup')
    expect(screen.getByRole('button', { name: 'סגירת החלון' })).not.toBeDisabled()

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
    for (const behind of ['.shop-tools', '.shop-actions', '.shop-menu', '.toast']) {
      expect(effectiveZ('.item-card-overlay'), `${behind} must stay below the item card`)
        .toBeGreaterThan(effectiveZ(behind))
    }
    expect(css).toMatch(/\.item-card-popup\{[^}]*width:min\(100%,440px\)[^}]*background:var\(--card\);pointer-events:auto/)
    expect(css).toMatch(/\.item-name-btn\{[^}]*min-height:26px[^}]*cursor:pointer/)
    expect(css).toMatch(/\.item-card-grid\{display:grid;grid-template-columns:1fr 1fr/)

    // Household privacy: purchases come only from households/h1.
    expect(h.snapshotPaths).toContain('households/h1/purchases')
    expect(h.snapshotPaths.some((path) => path.includes('households/h2'))).toBe(false)
  })

  it('שינוי קטגוריה מכרטיס הפריט נשמר, והשורה בלי בחירת קטגוריה (#47)', async () => {
    render(<App />)
    const nameBtn = await screen.findByRole('button', { name: 'כרטיס פריט חלב' })
    const row = nameBtn.closest('li') as HTMLElement
    expect(row.querySelector('[aria-label="קטגוריה"]')).toBeNull()
    fireEvent.click(nameBtn)
    const dialog = screen.getByRole('dialog', { name: 'כרטיס פריט: חלב' })
    fireEvent.click(dialog.querySelector('[aria-label="קטגוריה"]')!)
    fireEvent.click(screen.getByRole('option', { name: 'משאלות לב' }))
    expect(h.ops).toContainEqual(['updateDoc',
      { __doc: 'households/h1/items/milk1' }, { cat: 'משאלות לב' }])
  })

  it('כפתורי כמות ונקנה לא פותחים כרטיס בטעות', async () => {
    render(<App />)
    await screen.findByRole('button', { name: 'כרטיס פריט חלב' })
    fireEvent.click(screen.getAllByRole('button', { name: 'הוסף כמות' })[0])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'סמן כנקנה' })[0])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
