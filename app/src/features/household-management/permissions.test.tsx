// Issue #15: changing existing members' permissions.
// Global admin: member / household manager / global admin, any household.
// Household manager: member / household manager only, own household only,
// and never a global-admin option or an admins/* write.
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'

const h = vi.hoisted(() => ({
  ops: [] as [string, unknown, unknown][],
  cols: [] as string[],
  adminDocs: {} as Record<string, boolean>,
}))

vi.mock('../../shared/firebase', () => ({ auth: {}, db: {}, WORKER_URL: 'https://shopping-reset-link.ehud-pinhas2.workers.dev' }))
vi.mock('firebase/firestore', () => {
  const snapDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data })
  return {
    collection: (_db: unknown, ...path: string[]) => ({ __col: path.join('/') }),
    doc: (...args: unknown[]) => {
      const first = args[0] as { __col?: string }
      if (first?.__col) return { __doc: first.__col + '/new' }
      return { __doc: args.slice(1).join('/') }
    },
    getDocsFromCache: async () => ({ docs: [] }),
    getDocs: async (target: { __col: string }) => {
      h.cols.push(target.__col)
      if (target.__col === 'households') return { docs: [
        snapDoc('h1', { name: 'משפחת פנחס', active: true }),
        snapDoc('h2', { name: 'משפחת בדיקה', active: true }),
      ] }
      return { docs: [] }
    },
    onSnapshot: (target: { __col?: string; __doc?: string }, ...args: unknown[]) => {
      const cb = args.find((a) => typeof a === 'function') as (s: unknown) => void
      if (target.__doc?.startsWith('admins/')) {
        const uid = target.__doc.split('/')[1]
        cb({ exists: () => uid in h.adminDocs, data: () => ({ active: h.adminDocs[uid] }) })
      } else if (target.__col?.endsWith('/members')) {
        h.cols.push(target.__col)
        cb({ docs: [
          snapDoc('me', { emailLower: 'me@pinhas.shoppinglist', active: true, displayName: 'אני', role: 'owner' }),
          snapDoc('u2', { emailLower: 'talmor@pinhas.shoppinglist', active: true, displayName: 'טלמור', role: 'member' }),
        ] })
      } else if (target.__col?.endsWith('/invites')) {
        cb({ docs: [] })
      }
      return () => {}
    },
    writeBatch: () => ({
      update: (ref: unknown, data: unknown) => h.ops.push(['batch.update', ref, data]),
      set: (ref: unknown, data: unknown, opts?: unknown) =>
        h.ops.push(['batch.set', ref, { data, opts }]),
      delete: (ref: unknown) => h.ops.push(['batch.delete', ref, null]),
      commit: async () => {},
    }),
    setDoc: async () => {},
    serverTimestamp: () => '__TS__',
  }
})

import Management from './household-management'

const user = { uid: 'me', email: 'me@pinhas.shoppinglist', getIdToken: async () => 't' } as never

async function choosePermission(name: string, option: string) {
  fireEvent.click(screen.getByRole('button', { name: 'הרשאה של ' + name }))
  fireEvent.click(await screen.findByRole('option', { name: new RegExp(option) }))
}

describe('שינוי הרשאות לחברים קיימים', () => {
  beforeEach(() => { h.ops.length = 0; h.cols.length = 0; h.adminDocs = {} })
  afterEach(() => cleanup())

  it('אדמין כללי מעניק אדמין ומסיר אותו, עם כתיבה ל־admins', async () => {
    render(<Management user={user} globalAdmin ownHousehold={null} showToast={() => {}} />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'אנשים והזמנות' }))[0])
    await screen.findByText('טלמור')
    // Self has no permission combo.
    expect(screen.queryByRole('button', { name: 'הרשאה של אני' })).not.toBeInTheDocument()
    expect(screen.getByText('ההרשאה שלך')).toBeInTheDocument()

    await choosePermission('טלמור', 'אדמין כללי')
    await waitFor(() => expect(h.ops).toContainEqual(
      ['batch.update', { __doc: 'households/h1/members/u2' }, { role: 'owner' }]))
    expect(h.ops).toContainEqual(
      ['batch.set', { __doc: 'admins/u2' },
        { data: { active: true, minAuthTime: 0 }, opts: { merge: true } }])

    h.ops.length = 0
    await choosePermission('טלמור', 'חבר רגיל')
    await waitFor(() => expect(h.ops).toContainEqual(
      ['batch.update', { __doc: 'households/h1/members/u2' }, { role: 'member' }]))
    expect(h.ops).toContainEqual(
      ['batch.set', { __doc: 'admins/u2' },
        { data: { active: false, minAuthTime: 0 }, opts: { merge: true } }])
  })

  it('אדמין כללי רואה אדמין קיים כערך הנבחר', async () => {
    h.adminDocs = { u2: true }
    render(<Management user={user} globalAdmin ownHousehold={null} showToast={() => {}} />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'אנשים והזמנות' }))[0])
    const combo = await screen.findByRole('button', { name: 'הרשאה של טלמור' })
    await waitFor(() => expect(combo).toHaveAttribute('data-value', 'global-admin'))
  })

  it('מנהל משק בית משנה רק חבר/מנהל בביתו, בלי אפשרות אדמין ובלי admins', async () => {
    render(<Management user={user} globalAdmin={false}
      ownHousehold={{ id: 'h1', name: 'משפחת פנחס' }} showToast={() => {}} />)
    await screen.findByText('טלמור')
    fireEvent.click(screen.getByRole('button', { name: 'הרשאה של טלמור' }))
    expect(await screen.findByRole('option', { name: /מנהל משק בית/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /אדמין כללי/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /מנהל משק בית/ }))
    await waitFor(() => expect(h.ops).toContainEqual(
      ['batch.update', { __doc: 'households/h1/members/u2' }, { role: 'owner' }]))
    // No global-admin write and no other household was ever queried.
    expect(h.ops.some(([, ref]) =>
      (ref as { __doc?: string }).__doc?.startsWith('admins/'))).toBe(false)
    expect(h.cols).not.toContain('households')
    expect(h.cols.some((c) => c.includes('h2'))).toBe(false)
  })
})
