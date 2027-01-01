// Regression guard (Ehud, 2026-12-25): the React preview must not silently
// lose live-app functionality or drift into a different screen structure.
// Checklist mirrors the live app. Mocked Firestore/Auth/fetch only.
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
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
          snapDoc('bread1', { text: 'לחם', done: true, cat: 'לחם ומאפים', listId: 'main', due: '2026-12-26',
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

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const stylesCss = readFileSync(join(process.cwd(), 'src/shared/styles.css'), 'utf8')
const appSource = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8')
const managementSource = readFileSync(join(process.cwd(), 'src/features/household-management/household-management.tsx'), 'utf8')
const comboSource = readFileSync(join(process.cwd(), 'src/shared/ui/combo.tsx'), 'utf8')
const allSources = readdirSync(join(process.cwd(), 'src'), { recursive: true })
  .filter((f) => String(f).endsWith('.tsx') && !String(f).includes('.test.'))
  .map((f) => readFileSync(join(process.cwd(), 'src', String(f)), 'utf8'))
  .join('\n')

function chooseCombo(label: string, option: string | RegExp) {
  fireEvent.click(screen.getByLabelText(label))
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveClass('combo-popup')
  fireEvent.click(screen.getByRole('option', { name: option }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
}

// Personal actions moved to the personal area (Ehud, 2026-12-25);
const LIVE_MENU = [
  'הרשימות שלי', 'ניהול משקי בית', "בקשת פיצ'ר", 'סיום קנייה',
  'ניקוי פריטים שנקנו',
]
const FORBIDDEN = ['אדמין', 'בעלים', 'חבר']

function fontPx(selector: string): number {
  const block = stylesCss.match(new RegExp(
    selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}'))?.[1] ?? ''
  const m = block.match(/font-size:(?:calc\()?([\d.]+)px/)
  if (!m) throw new Error('no font-size for ' + selector)
  return Number(m[1])
}

describe('טסטי הגנה מול האפליקציה החיה', () => {
  beforeEach(() => {
    h.ops.length = 0; h.counter = 0; localStorage.clear()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.endsWith('/reset-link')
        ? { link: 'https://example.test/reset' } : { created: true },
    })))
  })
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

  it('מסך ראשי: כל רשימת החיה קיימת, תפריט פעולות בסדר הנכון', async () => {
    await renderReady()
    const combo = screen.getByLabelText('בחירת רשימה')
    expect(combo.tagName).toBe('BUTTON')
    expect(combo).toHaveAttribute('data-value', 'main')
    expect(combo).toHaveTextContent('הרשימה הראשית')
    fireEvent.click(combo)
    expect(screen.getAllByRole('option').map((o) => o.textContent?.replace('✓|נבחר', '')))
      .toEqual(expect.arrayContaining([expect.stringContaining('הרשימה הראשית'), expect.stringContaining('קניות לשבת')]))
    expect(screen.getByRole('option', { name: /הרשימה הראשית/ }))
      .toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'ביטול' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'הרשימות' })).toBeInTheDocument()
    expect(screen.getByText('פעולות נוספות')).toBeInTheDocument()
    const menu = document.querySelector('.shop-menu')!
    expect([...menu.querySelectorAll('button')].map((b) => b.textContent?.trim()))
      .toEqual(LIVE_MENU)
    expect(await screen.findByText(/היסטוריית קניות \(1\)/)).toBeInTheDocument()
    expect(screen.getByText(/הוסרו לאחרונה \(1\)/)).toBeInTheDocument()
    expect(screen.getByText('הזמנות ממתינות')).toBeInTheDocument()
    expect(screen.getByLabelText('פריטים לקנייה, אפשר בלי פסיקים')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'הוספה' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /האזור האישי שלי/ })).toBeInTheDocument()
  })

  it('מבנה: רשימות לא פרוסות, אין ניווט תחתון, אין כותרת ענקית, שפה פשוטה', async () => {
    const { container } = render(<App />)
    await screen.findByText('חלב')
    // other list names appear only inside the combobox, never as spread buttons/tabs
    expect(screen.queryByRole('button', { name: /קניות לשבת/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(container.querySelector('nav')).toBeNull()
    expect(container.querySelector('.bottom-nav,.tab-bar,.hero,.app-hero')).toBeNull()
    const header = container.querySelector('header.app-header')!
    expect(header).not.toBeNull()
    expect(header.querySelector('h1')?.textContent).toBe('רשימת קניות')
    for (const w of FORBIDDEN) expect(screen.queryByText(w)).not.toBeInTheDocument()
    expect(appSource).not.toMatch(/bottom-nav|tab-bar|className="hero/)
  })

  it('גדלי כתב בטווח החיה, לא גדול מדי', () => {
    expect(fontPx('.item-name')).toBeGreaterThanOrEqual(16)
    expect(fontPx('.item-name')).toBeLessThanOrEqual(18)
    expect(fontPx('.who')).toBeLessThanOrEqual(13)
    expect(fontPx('.added')).toBeLessThanOrEqual(13)
    expect(fontPx('.primary')).toBeLessThanOrEqual(17)
    expect(fontPx('.list-select')).toBeLessThanOrEqual(17)
    expect(fontPx('.screen-head h1')).toBeLessThanOrEqual(22)
    expect(fontPx('.login-title h1')).toBeLessThanOrEqual(24)
    // no giant display text anywhere in the stylesheet
    const sizes = [...stylesCss.matchAll(/font-size:(?:calc\()?([\d.]+)px/g)].map((m) => Number(m[1]))
    expect(Math.max(...sizes)).toBeLessThanOrEqual(28)
  })

  it('פריסה 360px: אין רוחב קבוע שגולש, הכול מתכווץ', () => {
    expect(stylesCss).toContain('*{box-sizing:border-box}')
    expect(stylesCss).toMatch(/\.phone\{max-width:560px/)
    expect(stylesCss).toMatch(/\.verify\{width:min\(92vw,440px\)/)
    expect(stylesCss).toMatch(/grid-template-columns:minmax\(0,1fr\)/)
    expect(stylesCss).toMatch(/\.item-main\{flex:1;min-width:0\}/)
    expect(stylesCss).toMatch(/\.list-combo\{flex:1;min-width:0/)
    expect(stylesCss).toMatch(/@media\(max-width:350px\)/)
    // fixed widths (not max-width) must fit a 360px phone with padding
    const fixed = [...stylesCss.matchAll(/(?<!max-)(?<!min-)width:(\d+)px/g)]
      .map((m) => Number(m[1]))
    expect(Math.max(...fixed)).toBeLessThanOrEqual(332)
    const menuW = Number(stylesCss.match(/\.shop-menu\{width:(\d+)px/)?.[1] ?? 0)
    expect(menuW).toBeLessThanOrEqual(332)
  })

  it('כל מסך נפתח ונסגר: רשימות, היסטוריה, שהוסרו', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'הרשימות' }))
    expect(await screen.findByRole('heading', { name: 'הרשימות' })).toBeInTheDocument()
    expect(screen.getByText('בארכיון')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /רשימה חדשה/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'סגירת החלון' }))
    expect(await screen.findByLabelText('בחירת רשימה')).toBeInTheDocument()
    const hist = screen.getByText(/היסטוריית קניות/).closest('details')!
    fireEvent.click(hist.querySelector('summary')!)
    expect(hist.open).toBe(true)
    expect(screen.getByRole('button', { name: 'העתק לרשימה' })).toBeInTheDocument()
    const trash = screen.getByText(/הוסרו לאחרונה/).closest('details')!
    fireEvent.click(trash.querySelector('summary')!)
    expect(trash.open).toBe(true)
    expect(screen.getByRole('button', { name: 'שחזר' })).toBeInTheDocument()
  })

  it('כל חלון נפתח ונסגר בלי לשנות נתונים: סיום, התקנה, סיסמה', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'סיום קנייה' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('רק הפריטים שסומנו כנקנו')
    fireEvent.click(screen.getByRole('button', { name: 'ביטול' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'התקנת האפליקציה בטלפון' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('התקנת האפליקציה בטלפון')
    fireEvent.click(screen.getByRole('button', { name: 'סגירה' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(screen.getByRole('button', { name: 'שינוי הסיסמה שלי' }))
    expect(await screen.findByLabelText('סיסמה נוכחית')).toBeInTheDocument()
    expect(screen.getByLabelText('סיסמה חדשה (לפחות 6 תווים)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ביטול' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(h.ops).toEqual([])
  })

  it('ניהול משקי בית: אנשים, יצירת חשבון ואיפוס נפתחים', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'ניהול משקי בית' }))
    expect(await screen.findByText('פתיחת משק בית חדש')).toBeInTheDocument()
    fireEvent.click((await screen.findAllByRole('button', { name: 'אנשים והזמנות' }))[0])
    expect(await screen.findByRole('heading', { name: 'יצירת חשבון והזמנה' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('anava')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'איפוס סיסמה' })[0])
    expect(await screen.findByLabelText('קישור לאיפוס סיסמה')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'שליחה בוואטסאפ' })).toBeInTheDocument()
    for (const w of FORBIDDEN) expect(screen.queryByText(w)).not.toBeInTheDocument()
  })

  it('אימות צהוב נפתח למילה לא ברורה וביטול לא מוסיף כלום', async () => {
    await renderReady()
    const input = screen.getByLabelText('פריטים לקנייה, אפשר בלי פסיקים')
    fireEvent.change(input, { target: { value: 'חלב טופו מעושן' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    expect(await screen.findByText('בדיקת ההקלדה')).toBeInTheDocument()
    expect(document.querySelector('.vchip.unclear')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'ביטול' }))
    expect(screen.queryByText('בדיקת ההקלדה')).not.toBeInTheDocument()
    expect(h.ops).toEqual([])
  })

  it('שפה פשוטה גם בקוד המסכים, בלי מילות תפקיד', () => {
    for (const src of [appSource, managementSource]) {
      for (const w of FORBIDDEN) {
        // role words may exist as data values, never as visible JSX text
        expect(src).not.toMatch(new RegExp('>\\s*' + w + '\\s*<'))
      }
    }
  })
})

describe('התנהגות אמיתית, לא רק טקסט', () => {
  beforeEach(() => {
    h.ops.length = 0; h.counter = 0; localStorage.clear()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.endsWith('/reset-link')
        ? { link: 'https://example.test/reset' } : { created: true },
    })))
  })
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

  it('קומבובוקס באמת מחליף רשימה וזוכר את הבחירה', async () => {
    await renderReady()
    expect(screen.getByText('חלב')).toBeInTheDocument()
    chooseCombo('בחירת רשימה', /קניות לשבת/)
    expect(screen.getByLabelText('בחירת רשימה')).toHaveAttribute('data-value', 'shabbat')
    expect(screen.queryByText('חלב')).not.toBeInTheDocument()
    expect(screen.getByText(/הרשימה ריקה/)).toBeInTheDocument()
    expect(localStorage.getItem('curList:u1:h1')).toBe('shabbat')
    chooseCombo('בחירת רשימה', /הרשימה הראשית/)
    expect(await screen.findByText('חלב')).toBeInTheDocument()
  })

  it('פעולות נוספות באמת פותח וסוגר תפריט', async () => {
    await renderReady()
    const details = document.querySelector('details.shop-actions') as HTMLDetailsElement
    expect(details.open).toBe(false)
    fireEvent.click(details.querySelector('summary')!)
    expect(details.open).toBe(true)
    for (const name of LIVE_MENU) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    fireEvent.click(details.querySelector('summary')!)
    expect(details.open).toBe(false)
  })

  it('הוספה מפצלת בלי פסיקים וממזגת כפילות לכמות', async () => {
    await renderReady()
    const input = screen.getByLabelText('פריטים לקנייה, אפשר בלי פסיקים')
    fireEvent.change(input, { target: { value: 'חלב גבינה לבנה' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    await screen.findByText(/עודכן לכמות|נוספו/)
    // milk merged into existing row, white cheese created as its own item
    expect(h.ops).toContainEqual(['batch.update',
      { __doc: 'households/h1/items/milk1' }, { qty: 2 }])
    const created = h.ops.filter(([op]) => op === 'batch.set')
      .map(([, , d]) => (d as { text: string }).text)
    expect(created).toContain('גבינה לבנה')
    expect(created).not.toContain('חלב גבינה לבנה')
  })

  it('כמות, נקנה, מחיקה ושחזור משנים נתונים', async () => {
    await renderReady()
    fireEvent.click(screen.getAllByRole('button', { name: 'הוסף כמות' })[0])
    expect(h.ops).toContainEqual(['updateDoc',
      { __doc: 'households/h1/items/milk1' }, { qty: 2 }])
    fireEvent.click(screen.getAllByRole('button', { name: 'סמן כנקנה' })[0])
    expect(h.ops.some(([op, , d]) => op === 'updateDoc' &&
      (d as { done?: boolean }).done === true)).toBe(true)
    const before = h.ops.length
    vi.useFakeTimers()
    fireEvent.click(screen.getAllByRole('button', { name: 'מחק' })[0])
    // countdown first; only its finish soft-deletes
    expect(screen.getByRole('button',
      { name: 'בטל מחיקה, נמחק בעוד 5 שניות' })).toBeInTheDocument()
    expect(h.ops.length).toBe(before)
    act(() => { vi.advanceTimersByTime(5000) })
    expect(h.ops.some(([op, , d]) => op === 'updateDoc' &&
      (d as { deleted?: boolean }).deleted === true)).toBe(true)
  })

  it('סיום קנייה מעביר נקנו להיסטוריה בטרנזקציה', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'סיום קנייה' }))
    fireEvent.click(screen.getByRole('button', { name: 'שמירת קנייה (1)' }))
    await screen.findByText('הקנייה נשמרה בהיסטוריה')
    expect(h.ops).toContainEqual(['tx.set', { __doc: 'households/h1/purchases/new1' },
      expect.objectContaining({ kind: 'purchase', count: 1 })])
    expect(h.ops).toContainEqual(['tx.delete',
      { __doc: 'households/h1/items/bread1' }, null])
    // open item is untouched
    expect(h.ops.some(([, ref]) =>
      (ref as { __doc?: string })?.__doc === 'households/h1/items/milk1' &&
      h.ops[h.ops.indexOf(h.ops.find((o) => o[1] === ref)!)]?.[0] === 'tx.delete')).toBe(false)
  })


  it('כל הקומבו מותאמים ומודרניים, בלי חלון מערכת, והבחירה באמת עובדת', async () => {
    await renderReady()
    // no native select/date picker anywhere in the app screens
    expect(document.querySelectorAll('select')).toHaveLength(0)
    expect(document.querySelectorAll('input[type="date"]')).toHaveLength(0)
    for (const src of [appSource, managementSource, comboSource]) {
      expect(src).not.toContain('<select')
      expect(src).not.toContain('type="date"')
    }
    // category/due combos live behind the small options button now
    fireEvent.click(screen.getByRole('button', { name: 'אפשרויות: קטגוריה ותאריך יעד' }))
    const combos = [...document.querySelectorAll('button.custom-combo')]
    expect(combos.length).toBeGreaterThanOrEqual(4)
    expect(stylesCss).toMatch(/\.combo-option\{[^}]*min-height:58px/)
    expect(stylesCss).toMatch(/\.combo-option\.selected\{[^}]*background:var\(--softer\)/)
    expect(stylesCss).toMatch(/button\.combo\.item-card-category\{[^}]*min-height:40px/)
    expect(stylesCss).toMatch(/\.calendar-day\.selected\{[^}]*background:var\(--g\)/)

    // cancel and outside-click close the list combo without changing it
    fireEvent.click(screen.getByLabelText('בחירת רשימה'))
    expect(screen.getByRole('dialog')).toHaveClass('combo-popup')
    fireEvent.click(document.querySelector('.combo-overlay')!)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('בחירת רשימה')).toHaveAttribute('data-value', 'main')
    expect(h.ops).toEqual([])

    // category combo lives in the item card (#47), not in the row
    expect(screen.queryByLabelText('קטגוריה')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'כרטיס פריט חלב' }))
    fireEvent.click(await screen.findByLabelText('קטגוריה'))
    expect(screen.getByRole('option', { name: /מוצרי חלב/ }))
      .toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('option', { name: 'ניקיון' }))
    // combo popup closes, item card stays open until סגירה
    expect(document.querySelector('.combo-popup')).toBeNull()
    expect(screen.getByRole('dialog', { name: 'כרטיס פריט: חלב' })).toBeInTheDocument()
    expect(h.ops).toContainEqual(['updateDoc',
      { __doc: 'households/h1/items/milk1' }, { cat: 'ניקיון' }])
    fireEvent.click(screen.getByRole('button', { name: 'סגירה' }))

    // item due-date combo opens our calendar; cancel keeps it, clear removes it
    fireEvent.click(screen.getByLabelText('תאריך יעד'))
    expect(screen.getByRole('heading', { name: 'לקנות עד מתי?' })).toBeInTheDocument()
    expect(document.querySelector('.calendar-grid')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'ביטול' }))
    expect(h.ops).toHaveLength(1)
    fireEvent.click(screen.getByLabelText('תאריך יעד'))
    fireEvent.click(screen.getByRole('option', { name: 'ללא תאריך' }))
    expect(h.ops).toContainEqual(['updateDoc',
      { __doc: 'households/h1/items/bread1' }, { due: '' }])

    // add-form category + due-date combos really apply to the new item
    chooseCombo('קטגוריה בהוספה', 'משקאות')
    expect(document.querySelector('#newCat')).toHaveAttribute('data-value', 'משקאות')
    fireEvent.click(screen.getByLabelText('תאריך יעד בהוספה'))
    fireEvent.click(screen.getByRole('option', { name: 'מחר' }))
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1)
    const dueValue = tomorrow.getFullYear() + '-' +
      String(tomorrow.getMonth() + 1).padStart(2, '0') + '-' +
      String(tomorrow.getDate()).padStart(2, '0')
    expect(document.querySelector('#newDue')).toHaveAttribute('data-value', dueValue)
    const input = screen.getByLabelText('פריטים לקנייה, אפשר בלי פסיקים')
    fireEvent.change(input, { target: { value: 'מיץ תפוזים' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    await screen.findByText(/נוספו|עודכן/)
    const created = h.ops.filter(([op]) => op === 'batch.set')
      .map(([, , d]) => d as { text: string; cat: string; due: string })
    expect(created).toContainEqual(expect.objectContaining(
      { text: 'מיץ תפוזים', cat: 'משקאות', due: dueValue }))
  })

  it('קומבו הרשאות בניהול משקי בית: ביטול לא משנה, בחירה חלה על ההזמנה', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'ניהול משקי בית' }))
    fireEvent.click((await screen.findAllByRole('button', { name: 'אנשים והזמנות' }))[0])
    const roleCombo = await screen.findByLabelText('מה מותר לו בבית')
    expect(roleCombo).toHaveAttribute('data-value', 'member')
    fireEvent.click(roleCombo)
    expect(screen.getByRole('option', { name: /לראות ולשנות את הרשימות/ }))
      .toHaveAttribute('aria-selected', 'true')
    fireEvent.click(document.querySelector('.combo-overlay')!)
    expect(screen.getByLabelText('מה מותר לו בבית')).toHaveAttribute('data-value', 'member')
    chooseCombo('מה מותר לו בבית', 'גם לנהל את הבית')
    expect(screen.getByLabelText('מה מותר לו בבית')).toHaveAttribute('data-value', 'owner')
    fireEvent.change(screen.getByPlaceholderText('anava.klinger'),
      { target: { value: 'test@klinger.shoppinglist' } })
    fireEvent.click(screen.getByRole('button', { name: 'יצירת חשבון והזמנה' }))
    await screen.findByText('החשבון נוצר וההזמנה ממתינה')
    expect(h.ops.some(([op, , d]) => op === 'setDoc' &&
      (d as { data?: { role?: string } }).data?.role === 'owner')).toBe(true)
  })

  it('פרטיות: כל הכתיבות רק למשק הבית של המשתמש', async () => {
    await renderReady()
    const input = screen.getByLabelText('פריטים לקנייה, אפשר בלי פסיקים')
    fireEvent.change(input, { target: { value: 'גבינה לבנה' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    await screen.findByRole('button', { name: 'הוספה' })
    for (const [, ref] of h.ops) {
      const docPath = (ref as { __doc?: string })?.__doc ?? ''
      expect(docPath.startsWith('households/h1/')).toBe(true)
      expect(docPath).not.toContain('households/h2')
    }
  })
})

describe('פופאפים מודרנים ואחידים (אהוד, 2026-12-25)', () => {
  beforeEach(() => {
    h.ops.length = 0; h.counter = 0; localStorage.clear()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.endsWith('/reset-link')
        ? { link: 'https://example.test/reset' } : { created: true },
    })))
  })
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

  const closePopup = async () => {
    const dialogs = await screen.findAllByRole('dialog')
    const dialog = dialogs[dialogs.length - 1]
    expect(dialog.querySelector('.popup-head')).not.toBeNull()
    const closes = screen.getAllByRole('button', { name: 'סגירת החלון' })
    fireEvent.click(closes[closes.length - 1])
    expect(screen.queryAllByRole('dialog')).toHaveLength(dialogs.length - 1)
  }

  it('כל חלון נפתח עם כותרת וכפתור סגירה, וסגירה לא משנה נתונים', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'סיום קנייה' }))
    expect(screen.getByRole('heading', { name: 'סיום קנייה' })).toBeInTheDocument()
    await closePopup()
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    expect(await screen.findByRole('heading', { name: 'האזור האישי שלי' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'התקנת האפליקציה בטלפון' }))
    await closePopup()
    fireEvent.click(screen.getByRole('button', { name: /האזור האישי שלי/ }))
    fireEvent.click(screen.getByRole('button', { name: 'שינוי הסיסמה שלי' }))
    await closePopup()
    fireEvent.click(screen.getByRole('button', { name: 'העתק לרשימה' }))
    expect(await screen.findByRole('heading', { name: 'להעתיק את הפריטים לרשימה?' })).toBeInTheDocument()
    await closePopup()
    const input = screen.getByLabelText('פריטים לקנייה, אפשר בלי פסיקים')
    fireEvent.change(input, { target: { value: 'חלב טופו מעושן' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    expect(await screen.findByText('בדיקת ההקלדה')).toBeInTheDocument()
    await closePopup()
    expect(h.ops).toEqual([])
  })

  it('חלונות רשימות: רשימה חדשה ושינוי שם נסגרים בלי שינוי, ארכיון עובד', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'הרשימות' }))
    fireEvent.click(screen.getByRole('button', { name: /רשימה חדשה/ }))
    fireEvent.change(await screen.findByLabelText('שם רשימה חדשה'), { target: { value: 'לא ייווצר' } })
    await closePopup()
    fireEvent.click(screen.getAllByRole('button', { name: 'שינוי שם' })[0])
    fireEvent.change(await screen.findByLabelText('שם חדש לרשימה'), { target: { value: 'לא ישתנה' } })
    await closePopup()
    expect(h.ops).toEqual([])
    fireEvent.click(screen.getAllByRole('button', { name: 'העבר לארכיון' })[0])
    await screen.findByText('הרשימה הועברה לארכיון')
    expect(h.ops.length).toBeGreaterThan(0)
  })

  it('ניהול משקי בית: חלון איפוס נסגר בכפתור הסגירה', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'ניהול משקי בית' }))
    fireEvent.click((await screen.findAllByRole('button', { name: 'אנשים והזמנות' }))[0])
    expect(await screen.findByRole('heading', { name: 'יצירת חשבון והזמנה' })).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'איפוס סיסמה' })[0])
    expect(await screen.findByLabelText('קישור לאיפוס סיסמה')).toBeInTheDocument()
    await closePopup()
  })

  it('פופאפ רשימות: נפתח מעל המסך, מעבר רשימה וסגירה בלי שינוי', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'הרשימות' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveClass('lists-popup')
    expect(screen.getByRole('heading', { name: 'הרשימות' })).toBeInTheDocument()
    expect(screen.getByText('נוכחית')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'מעבר לרשימה קניות לשבת' }))
      .toHaveTextContent('ריקה')
    expect(screen.getByText('בארכיון')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'החזר לפעילה' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'מעבר לרשימה קניות לשבת' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('בחירת רשימה')).toHaveAttribute('data-value', 'shabbat')
    expect(screen.queryByText('חלב')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'הרשימות' }))
    await closePopup()
    expect(screen.getByLabelText('בחירת רשימה')).toHaveAttribute('data-value', 'shabbat')
    expect(h.ops).toEqual([])
  })

  it('עיצוב פופאפ אחיד: מעוגל, צל, גלילה בתוך החלון, נוח ב־360px', () => {
    expect(stylesCss).toMatch(/\.overlay\{[^}]*backdrop-filter:blur/)
    expect(stylesCss).toMatch(/\.verify\{width:min\(100%,440px\);max-height:calc\(100dvh - 28px\);overflow-y:auto/)
    expect(stylesCss).toMatch(/\.verify\{[^}]*border-radius:24px/)
    expect(stylesCss).toMatch(/\.popup-close\{[^}]*width:44px;height:44px/)
    expect(stylesCss).toMatch(/\.verify-actions\{position:sticky/)
    expect(stylesCss).toMatch(/\.shop-menu\{width:248px[^}]*border-radius:18px/)
    expect(stylesCss).toContain('.verify{max-height:calc(100dvh - 20px);padding:16px')
    expect(stylesCss).toMatch(/\.lists-popup \.lrow\{[^}]*border-radius:18px/)
    expect(stylesCss).toMatch(/\.lists-popup \.lbody\{[^}]*min-height:56px/)
    expect(stylesCss).toMatch(/\.list-actions \.ibtn\{min-height:46px/)
    expect(stylesCss).toContain('.current-badge{display:none}')
    // every dialog in code uses the one popup header
    expect(allSources.match(/<PopupHead /g)?.length).toBe(19)
    expect(managementSource.match(/<PopupHead /g)?.length).toBe(2)
    expect(appSource).not.toMatch(/<h3 id="(install|newList|finish|copy|rename|selfPw|verify)Title"/)
  })
})
