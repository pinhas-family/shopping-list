import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { describe, it, expect, afterEach, vi } from 'vitest'

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, cb: (u: null) => void) => { cb(null); return () => {} },
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  EmailAuthProvider: { credential: vi.fn() },
  reauthenticateWithCredential: vi.fn(),
  updatePassword: vi.fn(), sendPasswordResetEmail: vi.fn(async () => {}),
  verifyPasswordResetCode: vi.fn(async () => ''), confirmPasswordReset: vi.fn(async () => {}),
}))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), collectionGroup: vi.fn(), deleteField: vi.fn(),
  doc: vi.fn(), getDoc: vi.fn(), getDocs: vi.fn(), getDocsFromCache: vi.fn(async () => ({ docs: [] })), onSnapshot: vi.fn(),
  orderBy: vi.fn(), query: vi.fn(), runTransaction: vi.fn(), setDoc: vi.fn(),
  serverTimestamp: vi.fn(), updateDoc: vi.fn(), where: vi.fn(),
  writeBatch: vi.fn(),
}))

import App from '../../App'
import {
  groupByCategory, isLegacyFamily, itemsForList, pickHousehold, shortName,
} from '../../shared/model'

describe('מסך כניסה', () => {
  afterEach(() => cleanup())
  it('מציג כניסה בשם משתמש וסיסמה בשפה פשוטה', () => {
    render(<App />)
    expect(screen.getByText('רשימת קניות')).toBeInTheDocument()
    expect(screen.getByLabelText('שם כניסה')).toBeInTheDocument()
    expect(screen.getByLabelText('סיסמה')).toBeInTheDocument()
    expect(screen.queryByText('אדמין')).not.toBeInTheDocument()
    expect(screen.queryByText('בעלים')).not.toBeInTheDocument()
    expect(screen.queryByText('חבר')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'שכחתי סיסמה' }))
    expect(screen.getByText(/הקלידו שם כניסה או אימייל/)).toBeInTheDocument()
  })
})

describe('מודל נתונים', () => {
  it('בוחר רק משק בית פעיל שהמשתמש חבר בו', () => {
    const picked = pickHousehold([
      { householdId: 'a', active: false },
      { householdId: 'b', active: true },
    ], null)
    expect(picked?.householdId).toBe('b')
    expect(pickHousehold([], null)).toBeNull()
  })
  it('מסנן פריטים לרשימה ומדלג על מחוקים', () => {
    const items = itemsForList([
      { id: '1', text: 'חלב', listId: 'main' },
      { id: '2', text: 'לחם', listId: 'other' },
      { id: '3', text: 'ביצים', listId: 'main', deleted: true },
      { id: '4', text: 'גבינה' },
    ], 'main')
    expect(items.map((i) => i.id)).toEqual(['1', '4'])
  })
  it('מקבץ לפי קטגוריה ומציג מי הוסיף', () => {
    const groups = groupByCategory([
      { id: '1', text: 'חלב', cat: 'מוצרי חלב', createdBy: 'talmor@pinhas.shoppinglist' },
      { id: '2', text: 'משהו', cat: 'לא קיים' },
    ])
    expect(groups.map(([c]) => c)).toEqual(['מוצרי חלב', 'אחר'])
    expect(shortName('talmor@pinhas.shoppinglist')).toBe('talmor')
  })
  it('גיבוי משפחה מקורית לא כולל משק בית אחר', () => {
    expect(isLegacyFamily('talmor@pinhas.shoppinglist')).toBe(true)
    expect(isLegacyFamily('anava@klinger.shoppinglist')).toBe(false)
  })
})
