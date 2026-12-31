// Issue #11: who is connected, in household management only.
// Mirror test: lives beside presence.ts / household-management.tsx.
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({
  calls: [] as string[], updates: [] as unknown[],
  listeners: {} as Record<string, (snap: unknown) => void>,
  serverCalls: [] as string[],
  serverMembers: null as null | { id: string; data: () => Record<string, unknown> }[],
}))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/firestore', () => {
  const snapDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data })
  const now = Date.now()
  return {
    collection: (_db: unknown, ...path: string[]) => ({ __col: path.join('/') }),
    doc: (...args: unknown[]) => {
      const first = args[0] as { __col?: string }
      if (first?.__col) return { __doc: first.__col + '/' + (args[1] ?? 'new') }
      return { __doc: args.slice(1).join('/') }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocsFromServer: async (target: { __col: string }) => {
      h.serverCalls.push(target.__col)
      if (target.__col === 'households/h1/members') return { docs: h.serverMembers ?? [
        snapDoc('u1', { emailLower: 'ehud.pinhas2@gmail.com', displayName: 'אהוד',
          active: true, lastSeenAt: { toMillis: () => now - 30_000 } }),
        snapDoc('u2', { emailLower: 'talmor@pinhas.shoppinglist', displayName: 'טלמור',
          active: true, lastSeenAt: { seconds: Math.floor((now - 86400_000) / 1000) } }),
        snapDoc('u3', { emailLower: 'ayala@pinhas.shoppinglist', displayName: 'איילה',
          active: true }),
      ] }
      if (target.__col === 'households/h1/invites') return { docs: [
        snapDoc('inv1', { emailLower: 'kobi@klinger.shoppinglist', status: 'pending' }),
      ] }
      return { docs: [] }
    },
    getDocs: async (target: { __col: string }) => {
      h.calls.push(target.__col)
      if (target.__col === 'households') return { docs: [
        snapDoc('h1', { name: 'משפחת פנחס', active: true }),
        snapDoc('h2', { name: 'משפחת קלינגר', active: true }),
      ] }
      return { docs: [] }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, cb: (snap: unknown) => void) => {
      const path = target.__col || target.__doc || ''
      h.calls.push(path)
      h.listeners[path] = cb
      if (target.__doc?.startsWith('admins/')) {
        cb({ exists: () => false, data: () => ({}) })
        return () => {}
      }
      if (target.__col === 'households/h1/members') cb({ docs: [
        snapDoc('u1', { emailLower: 'ehud.pinhas2@gmail.com', displayName: 'אהוד',
          active: true, lastSeenAt: { toMillis: () => now - 30_000 } }),
        snapDoc('u2', { emailLower: 'talmor@pinhas.shoppinglist', displayName: 'טלמור',
          active: true, lastSeenAt: { seconds: Math.floor((now - 86400_000) / 1000) } }),
        snapDoc('u3', { emailLower: 'ayala@pinhas.shoppinglist', displayName: 'איילה',
          active: true }),
      ] })
      if (target.__col === 'households/h1/invites') cb({ docs: [
        snapDoc('inv1', { emailLower: 'kobi@klinger.shoppinglist', status: 'pending' }),
      ] })
      return () => { delete h.listeners[path] }
    },
    serverTimestamp: () => '__TS__',
    setDoc: async () => {},
    updateDoc: async (ref: unknown, data: unknown) => { h.updates.push([ref, data]) },
    writeBatch: () => ({ set: () => {}, commit: async () => {} }),
  }
})

import Management from './household-management'
import { isConnectedNow, presenceLabel, presenceStatus, recordPresence } from './presence'

describe('מי מחובר בניהול משקי הבית', () => {
  beforeEach(() => {
    h.calls.length = 0; h.updates.length = 0; h.listeners = {}
    h.serverCalls.length = 0; h.serverMembers = null
  })
  afterEach(() => cleanup())

  it('תווית נוכחות: מחובר עכשיו, נראה לאחרונה, טרם נראה', () => {
    const now = Date.now()
    expect(presenceLabel(now - 60_000, now)).toBe('מחובר עכשיו')
    expect(isConnectedNow(now - 60_000, now)).toBe(true)
    expect(presenceLabel(now - 86400_000, now)).toMatch(/^נראה לאחרונה:/)
    expect(isConnectedNow(now - 86400_000, now)).toBe(false)
    expect(presenceLabel(undefined, now)).toBe('טרם נראה באפליקציה')
    expect(presenceLabel({ seconds: Math.floor(now / 1000) }, now)).toBe('מחובר עכשיו')
    expect(presenceStatus(now - 60_000, now)).toBe('connected')
    expect(presenceStatus(now - 86400_000, now)).toBe('recent')
    expect(presenceStatus(undefined, now)).toBe('never')
  })

  it('שורת סטטוס החיבור קטנה מעט משאר השורות', () => {
    const css = readFileSync(join(process.cwd(), 'src/shared/styles.css'), 'utf8')
    expect(css).toMatch(/\.presence-status\{[^}]*font-size:calc\(12px \* var\(--text-scale\)\)/)
  })

  it('פעימת נוכחות כותבת רק למסמך החבר של עצמי במשק הבית שלי', async () => {
    await recordPresence('h1', 'u1')
    expect(h.updates).toEqual([
      [{ __doc: 'households/h1/members/u1' }, { lastSeenAt: '__TS__' }],
    ])
  })

  it('מסך ניהול מראה נוכחות לאנשי משק הבית הנבחר בלבד', async () => {
    render(<Management user={{ uid: 'u1' } as never} globalAdmin ownHousehold={null} showToast={() => {}} />)
    const buttons = await screen.findAllByRole('button', { name: 'אנשים והזמנות' })
    fireEvent.click(buttons[0])
    expect(await screen.findByText(/מחובר עכשיו/)).toBeInTheDocument()
    expect(screen.getByText(/נראה לאחרונה:/)).toBeInTheDocument()
    expect(screen.getByText('טרם נראה באפליקציה')).toBeInTheDocument()
    expect(screen.getByText('טרם נכנס לאפליקציה')).toBeInTheDocument()
    // No refresh button: presence updates itself in real time.
    expect(screen.queryByRole('button', { name: 'רענון' })).not.toBeInTheDocument()
    expect(screen.getByText(/מתעדכן אוטומטית/)).toBeInTheDocument()
    // Colour by status: green connected, orange recent, grey never.
    expect(screen.getByText(/מחובר עכשיו/).closest('.presence-status'))
      .toHaveClass('presence-connected')
    expect(screen.getByText(/נראה לאחרונה:/).closest('.presence-status'))
      .toHaveClass('presence-recent')
    expect(screen.getByText('טרם נראה באפליקציה').closest('.presence-status'))
      .toHaveClass('presence-never')
    // A live snapshot (Ayala just opened the app) updates the screen
    // by itself, without any button press.
    const snapDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data })
    act(() => {
      h.listeners['households/h1/members']({ docs: [
        snapDoc('u1', { emailLower: 'ehud.pinhas2@gmail.com', displayName: 'אהוד',
          active: true, lastSeenAt: Date.now() - 30_000 }),
        snapDoc('u3', { emailLower: 'ayala@pinhas.shoppinglist', displayName: 'איילה',
          active: true, lastSeenAt: Date.now() - 5_000 }),
      ] })
    })
    expect(screen.queryByText('טרם נראה באפליקציה')).not.toBeInTheDocument()
    expect(screen.getAllByText(/מחובר עכשיו/)).toHaveLength(2)
    // Privacy: only the selected household's people were loaded,
    // and no lists/items of any household were queried.
    expect(h.calls).toContain('households/h1/members')
    expect(h.calls.some((c) => c.includes('h2'))).toBe(false)
    expect(h.calls.some((c) => c.includes('/items') || c.includes('/lists'))).toBe(false)
  })

  it('פתיחת המסך וחזרה לאפליקציה מרעננות מהשרת בלי pull-to-refresh', async () => {
    render(<Management user={{ uid: 'u1' } as never} globalAdmin ownHousehold={null} showToast={() => {}} />)
    const buttons = await screen.findAllByRole('button', { name: 'אנשים והזמנות' })
    fireEvent.click(buttons[0])
    // Opening the people screen forces one server read by itself.
    expect(await screen.findByText('טרם נראה באפליקציה')).toBeInTheDocument()
    expect(h.serverCalls).toContain('households/h1/members')
    const callsAfterOpen = h.serverCalls.length
    // Phone slept and came back: the listener snapshot is stale
    // (Ayala still "never seen"), but the server knows she is in.
    const snapDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data })
    h.serverMembers = [
      snapDoc('u1', { emailLower: 'ehud.pinhas2@gmail.com', displayName: 'אהוד',
        active: true, lastSeenAt: Date.now() - 30_000 }),
      snapDoc('u3', { emailLower: 'ayala@pinhas.shoppinglist', displayName: 'איילה',
        active: true, lastSeenAt: Date.now() - 5_000 }),
    ]
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(screen.queryByText('טרם נראה באפליקציה')).not.toBeInTheDocument()
    expect(screen.getAllByText(/מחובר עכשיו/)).toHaveLength(2)
    expect(h.serverCalls.length).toBeGreaterThan(callsAfterOpen)
    // Server refresh stays inside the selected household only.
    expect(h.serverCalls.every((c) => c.startsWith('households/h1/'))).toBe(true)
  })
})
