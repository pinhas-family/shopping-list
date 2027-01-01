import { describe, expect, it } from 'vitest'
import { planLegacyReconcile } from './legacy-reconcile'

describe('איחוד נתונים ישנים למשק הבית', () => {
  it('מעתיק רק פריטים שקיימים בישן ולא במשק הבית, בלי כפילויות', () => {
    const household = [
      { id: 'a', text: 'קוטג׳', done: false },
      { id: 'b', text: 'מגבונים', done: false },
      { id: 'c', text: 'חלב', deleted: true },
    ]
    const legacy = [
      { id: 'a', text: 'קוטג׳', done: false, qty: 12 },
      { id: 'c', text: 'חלב', deleted: true },
      { id: 'd', text: 'שום', done: false },
      { id: 'e', text: 'בית על הים', cat: 'משאלות לב', done: false },
    ]
    const plan = planLegacyReconcile(household, legacy)
    expect(plan.copyFromLegacy.map((i) => i.id)).toEqual(['d', 'e'])
    expect(plan.conflicts).toEqual(['a'])
    // Union open: a, b, d, e (c is deleted) — one copy of each id.
    expect(plan.unionOpen).toBe(4)
  })
})
