import { describe, expect, it } from 'vitest'
import {
  normalizePurchase, purchaseItems, purchaseSnapshotFields, restoredItemData,
} from './purchase-snapshot'

describe('purchase snapshot (issues #105, #106)', () => {
  it('bounds the snapshot and records every original creator', () => {
    const fields = purchaseSnapshotFields([
      { id: 'i1', text: 'חלב', done: true, listId: 'main',
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u-talmor',
        createdAt: { seconds: 1_700_000_000 }, pendingSync: true },
      { id: 'i2', text: 'x'.repeat(500), done: true, listId: 'main',
        createdByUid: 'u-ehud', qty: 5000 },
    ])
    expect(fields.count).toBe(2)
    expect(fields.itemCreators).toEqual({ i1: 'u-talmor', i2: 'u-ehud' })
    const items = purchaseItems({ id: 'p1', ...fields })
    expect(items[0]).toMatchObject({ id: 'i1', createdByUid: 'u-talmor',
      createdAt: 1_700_000_000_000 })
    expect(items[0]).not.toHaveProperty('pendingSync')
    expect(items[1].text).toHaveLength(200)
    expect(items[1].qty).toBe(999)
  })

  it('undo restores the original creator, not whoever cancelled', () => {
    const data = restoredItemData(
      { id: 'i1', text: 'חלב', done: true, listId: 'main',
        createdBy: 'talmor@pinhas.shoppinglist', createdByUid: 'u-talmor' },
      'p1')
    expect(data).toMatchObject({ text: 'חלב', createdByUid: 'u-talmor',
      restoredFromPurchaseId: 'p1' })
    expect(data).not.toHaveProperty('id')
  })

  it('still reads legacy purchases with an items array', () => {
    const legacy = { id: 'p0', items: [{ id: 'i1', text: 'לחם' }] }
    expect(normalizePurchase(legacy).items).toEqual(legacy.items)
    expect(purchaseItems({ id: 'bad', itemsJson: 'not json' })).toEqual([])
  })
})
