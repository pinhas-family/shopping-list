// Write-stage UI tests with a mocked Firestore/Auth. No network and no
// family data: the household, items and learning doc are all fixtures.
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'

const h = vi.hoisted(() => ({
  ops: [] as [string, unknown, unknown][],
  counter: 0,
  recognition: null as null | {
    lang: string; interimResults: boolean; continuous: boolean
    onresult: ((e: unknown) => void) | null
    onerror: ((e: { error: string }) => void) | null
    onend: (() => void) | null
    start: () => void; stop: () => void
  },
}))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, cb: (u: unknown) => void) => {
    cb({ uid: 'u1', email: 'talmor@pinhas.shoppinglist' })
    return () => {}
  },
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  EmailAuthProvider: { credential: vi.fn() },
  reauthenticateWithCredential: vi.fn(),
  updatePassword: vi.fn(), sendPasswordResetEmail: vi.fn(async () => {}),
  verifyPasswordResetCode: vi.fn(async () => ''), confirmPasswordReset: vi.fn(async () => {}),
}))
vi.mock('firebase/firestore', () => {
  const snapDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data })
  return {
    collection: (_db: unknown, ...path: string[]) => ({ __col: path.join('/') }),
    collectionGroup: (_db: unknown, name: string) => ({ __col: 'group:' + name }),
    doc: (...args: unknown[]) => {
      const first = args[0] as { __col?: string }
      if (first && first.__col) {
        return { __doc: first.__col + '/' + (args[1] ?? 'new' + (++h.counter)) }
      }
      return { __doc: args.slice(1).join('/') }
    },
    query: (col: { __col: string }) => ({ __col: col.__col }),
    orderBy: vi.fn(), where: vi.fn(),
    getDoc: async (ref: { __doc: string }) => ref.__doc === 'households/h1'
      ? { exists: () => true, data: () => ({ name: 'משפחת פנחס' }) }
      : ref.__doc.endsWith('/lists/main')
        ? { exists: () => true, data: () => ({ name: 'הרשימה הראשית' }) }
        : { exists: () => false, data: () => ({}) },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async () => ({
      docs: [{
        ref: { parent: { parent: { id: 'h1' } } },
        data: () => ({ role: 'member', active: true }),
      }],
    }),
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      if (target.__doc?.startsWith('admins/')) {
        const mgr = false && target.__doc === 'admins/u1'
        cb({ exists: () => mgr, data: () => ({ active: mgr }) })
      } else if (target.__doc?.endsWith('settings/voiceLearning')) {
        cb({ exists: () => true, data: () => ({ phrases: ['ממרח חרובים'] }) })
      } else if (target.__col?.endsWith('/lists')) {
        cb({ docs: [snapDoc('main', { name: 'הרשימה הראשית', createdAt: 1 })] })
      } else if (target.__col?.endsWith('/items')) {
        cb({
          docs: [snapDoc('milk1', {
            text: 'חלב', done: false, due: '', cat: 'מוצרי חלב', listId: 'main',
            createdBy: 'ehud@pinhas.shoppinglist', createdByUid: 'u0', createdAt: 1,
          })],
        })
      }
      return () => {}
    },
    writeBatch: () => ({
      update: (ref: unknown, data: unknown) => h.ops.push(['batch.update', ref, data]),
      set: (ref: unknown, data: unknown) => h.ops.push(['batch.set', ref, data]),
      commit: async () => {},
    }),
    updateDoc: async (ref: unknown, data: unknown) => { if (!(data && typeof data === 'object' && 'lastSeenAt' in data)) h.ops.push(['updateDoc', ref, data]) },
    setDoc: async (ref: unknown, data: unknown) => { h.ops.push(['setDoc', ref, data]) },
    deleteField: () => '__DELETE__',
    serverTimestamp: () => '__TS__',
    runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<void>) => {
      await fn({
        get: async () => ({ exists: () => true, data: () => ({ phrases: ['ממרח חרובים'] }) }),
        set: (ref: unknown, data: unknown) => h.ops.push(['learn.set', ref, data]),
      })
    },
  }
})

import App from '../../App'

async function renderReady() {
  render(<App />)
  const input = await screen.findByLabelText('פריטים לקנייה, אפשר בלי פסיקים')
  await screen.findByText('חלב')
  return input as HTMLInputElement
}

describe('כתיבה בממשק (Firestore מדומה)', () => {
  beforeEach(() => {
    h.ops.length = 0
    h.counter = 0
    h.recognition = null
    localStorage.clear()
    delete (window as unknown as Record<string, unknown>).SpeechRecognition
  })
  afterEach(() => cleanup())

  it('מציג מי הוסיף, בלי מילים של מנהלים ובלי עריכת פריט', async () => {
    await renderReady()
    expect(screen.getByText('אהוד')).toBeInTheDocument()
    expect(screen.queryByText('אדמין')).not.toBeInTheDocument()
    expect(screen.queryByText('בעלים')).not.toBeInTheDocument()
    expect(screen.queryByText('קריאה בלבד')).not.toBeInTheDocument()
  })

  it('הוספת חלב בהקלדה ממזגת לכמות 2 עם הודעה קצרה בלי ביטול', async () => {
    const input = await renderReady()
    fireEvent.change(input, { target: { value: 'חלב' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    await screen.findByText('חלב עודכן לכמות 2')
    expect(screen.queryByRole('button', { name: 'ביטול' })).not.toBeInTheDocument()
    expect(h.ops).toEqual([
      ['batch.update', { __doc: 'households/h1/items/milk1' }, { qty: 2 }],
    ])
    expect(input.value).toBe('')
  })

  it('הוספה חדשה שומרת מי הוסיף, קטגוריה מנוחשת וכמות', async () => {
    const input = await renderReady()
    fireEvent.change(input, { target: { value: 'שני לחם' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    await screen.findByRole('button', { name: 'הוספה' }) // form stays; toast only for >1/merge
    expect(h.ops).toEqual([
      ['batch.set', { __doc: 'households/h1/items/new1' }, {
        text: 'לחם', done: false, due: '', cat: 'לחם ומאפים', listId: 'main',
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1',
        createdAt: '__TS__', qty: 2,
      }],
    ])
  })

  it('אפשרויות סגורות כברירת מחדל, נפתחות בלחיצה ונסגרות שוב', async () => {
    await renderReady()
    const options = screen.getByRole('button', { name: 'אפשרויות: קטגוריה ותאריך יעד' })
    expect(options).toHaveTextContent('')
    const add = screen.getByRole('button', { name: 'הוספה' })
    expect(add).toHaveTextContent('')
    expect(add.querySelector('svg')).not.toBeNull()
    expect(options.querySelector('svg')).not.toBeNull()
    expect(options).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('קטגוריה או תאריך יעד')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'קטגוריה בהוספה' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'תאריך יעד בהוספה' })).not.toBeInTheDocument()
    fireEvent.click(options)
    expect(options).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'קטגוריה בהוספה' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'תאריך יעד בהוספה' })).toBeInTheDocument()
    fireEvent.click(options)
    expect(options).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'קטגוריה בהוספה' })).not.toBeInTheDocument()
  })

  it('קטגוריה ותאריך מהאפשרויות נשמרים בהוספת הפריט', async () => {
    const input = await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'אפשרויות: קטגוריה ותאריך יעד' }))
    fireEvent.click(screen.getByRole('button', { name: 'קטגוריה בהוספה' }))
    fireEvent.click(screen.getByRole('option', { name: /משאלות לב/ }))
    fireEvent.click(screen.getByRole('button', { name: 'תאריך יעד בהוספה' }))
    fireEvent.click(screen.getByRole('option', { name: 'מחר' }))
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    const pad = (n: number) => String(n).padStart(2, '0')
    const due = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`
    fireEvent.change(input, { target: { value: 'לחם' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    expect(h.ops).toEqual([
      ['batch.set', { __doc: 'households/h1/items/new1' }, {
        text: 'לחם', done: false, due, cat: 'משאלות לב', listId: 'main',
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u1',
        createdAt: '__TS__',
      }],
    ])
  })

  it('מילה לא ברורה פותחת מסך אימות צהוב, ביטול שומר את הטקסט', async () => {
    const input = await renderReady()
    fireEvent.change(input, { target: { value: 'חלב טופו מעושן' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    expect(await screen.findByText('בדיקת ההקלדה')).toBeInTheDocument()
    expect(screen.getByText('לא ברור — מוצר אחד או כמה?')).toBeInTheDocument()
    expect(document.querySelector('.vchip.unclear')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'ביטול' }))
    expect(screen.queryByText('בדיקת ההקלדה')).not.toBeInTheDocument()
    expect(input.value).toBe('חלב טופו מעושן')
    expect(h.ops).toEqual([])
  })

  it('אישור במסך האימות מוסיף ולומד בענן של משק הבית', async () => {
    const input = await renderReady()
    fireEvent.change(input, { target: { value: 'חלב טופו מעושן' } })
    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }))
    await screen.findByText('בדיקת ההקלדה')
    fireEvent.click(screen.getByRole('button', { name: 'הוסף הכול' }))
    await screen.findByText('נוספו 1 פריטים, 1 עודכנו בכמות')
    expect(h.ops).toContainEqual(
      ['batch.update', { __doc: 'households/h1/items/milk1' }, { qty: 2 }])
    expect(h.ops).toContainEqual(['batch.set', { __doc: 'households/h1/items/new1' },
      expect.objectContaining({ text: 'טופו מעושן', createdBy: 'talmor@pinhas.shoppinglist' })])
    expect(h.ops).toContainEqual(['learn.set',
      { __doc: 'households/h1/settings/voiceLearning' },
      expect.objectContaining({ phrases: ['ממרח חרובים', 'טופו מעושן'], version: 1, updatedByUid: 'u1' })])
  })

  it('כמות +/− וסימון נקנה; פריט של אחר לא נמחק', async () => {
    await renderReady()
    const minus = screen.getByRole('button', { name: 'הפחת כמות' })
    expect(minus).toBeDisabled() // minimum 1
    fireEvent.click(screen.getByRole('button', { name: 'הוסף כמות' }))
    fireEvent.click(screen.getByRole('button', { name: 'סמן כנקנה' }))
    // The fixture item was added by Ehud (u0); Talmor (u1) is not a manager.
    expect(screen.getByRole('button', { name: 'מחיקה רק למי שהוסיף' })).toBeDisabled()
    expect(screen.getByText('רק מי שהוסיף יכול למחוק')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'מחק' })).not.toBeInTheDocument()
    expect(h.ops).toContainEqual(['updateDoc', { __doc: 'households/h1/items/milk1' }, { qty: 2 }])
    expect(h.ops).toContainEqual(['updateDoc', { __doc: 'households/h1/items/milk1' },
      { done: true, doneBy: 'talmor@pinhas.shoppinglist' }])
    expect(h.ops.some(([, , d]) => (d as { deleted?: boolean }).deleted === true)).toBe(false)
  })

  it('דיבור בעברית מוסיף פריטים, וביטוי נלמד לא דורש אימות', async () => {
    class FakeRecognition {
      lang = ''; interimResults = true; continuous = true
      onresult: ((e: unknown) => void) | null = null
      onerror: ((e: { error: string }) => void) | null = null
      onend: (() => void) | null = null
      constructor() { h.recognition = this as never }
      start() {}
      stop() { this.onend?.() }
    }
    ;(window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'הוספה בדיבור' }))
    const rec = h.recognition!
    expect(rec.lang).toBe('he-IL')
    expect(rec.interimResults).toBe(false)
    expect(rec.continuous).toBe(false)
    act(() => {
      rec.onresult?.({ results: [{ isFinal: true, 0: { transcript: 'ממרח חרובים ביצים' } }] })
      rec.onend?.()
    })
    await screen.findByText('נוספו 2 פריטים')
    expect(screen.queryByText('בדיקת ההכתבה')).not.toBeInTheDocument()
    const created = h.ops.filter(([op]) => op === 'batch.set')
      .map(([, , data]) => (data as { text: string }).text)
    expect(created).toEqual(['ממרח חרובים', 'ביצים'])
  })
})
