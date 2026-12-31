import type { Purchase, ShopItem } from '../../shared/model'

// Issue #105/#106: a purchase stores a bounded JSON snapshot instead of an
// unbounded array of arbitrary maps (Firestore rules cannot iterate a list,
// but they can bound a string), plus the original creator of every item so
// undo can restore delete permission to whoever added it.
export const MAX_PURCHASE_ITEMS = 400
export const MAX_PURCHASE_JSON = 200_000

type Snapshot = Record<string, unknown>

function createdAtMs(value: ShopItem['createdAt']): number | undefined {
  if (typeof value === 'number') return value < 10_000_000_000 ? value * 1000 : value
  if (value?.toDate) return value.toDate().getTime()
  if (typeof value?.seconds === 'number') return value.seconds * 1000
  return undefined
}

export function snapshotPurchaseItems(items: ShopItem[]): Snapshot[] {
  return items.slice(0, MAX_PURCHASE_ITEMS).map((item) => {
    const out: Snapshot = { id: item.id }
    if (item.text) out.text = String(item.text).slice(0, 200)
    if (item.name) out.name = String(item.name).slice(0, 200)
    out.done = Boolean(item.done)
    out.due = String(item.due || '').slice(0, 20)
    out.cat = String(item.cat || 'אחר').slice(0, 40)
    out.listId = String(item.listId || 'main').slice(0, 100)
    if (typeof item.qty === 'number' && item.qty > 0) out.qty = Math.min(item.qty, 999)
    if (item.createdBy) out.createdBy = String(item.createdBy).slice(0, 254)
    if (item.createdByUid) out.createdByUid = String(item.createdByUid).slice(0, 128)
    const ms = createdAtMs(item.createdAt)
    if (ms) out.createdAt = ms
    if (item.doneBy) out.doneBy = String(item.doneBy).slice(0, 254)
    out.deleted = Boolean(item.deleted)
    if (typeof item.deletedAt === 'number') out.deletedAt = item.deletedAt
    if (item.deletedBy) out.deletedBy = String(item.deletedBy).slice(0, 254)
    return out
  })
}

export function purchaseSnapshotFields(items: ShopItem[]) {
  const snapshots = snapshotPurchaseItems(items)
  const itemCreators: Record<string, string> = {}
  for (const item of snapshots) {
    itemCreators[String(item.id)] = String(item.createdByUid || '')
  }
  return {
    itemsJson: JSON.stringify(snapshots),
    itemCreators,
    count: snapshots.length,
  }
}

export function purchaseItems(purchase: Purchase | Record<string, unknown>): ShopItem[] {
  const raw = (purchase as Purchase).items
  if (Array.isArray(raw)) return raw
  const json = (purchase as Purchase).itemsJson
  if (typeof json !== 'string' || json.length > MAX_PURCHASE_JSON) return []
  try {
    const parsed = JSON.parse(json)
    return Array.isArray(parsed) ? parsed.slice(0, MAX_PURCHASE_ITEMS) : []
  } catch { return [] }
}

export function normalizePurchase(purchase: Purchase): Purchase {
  return { ...purchase, items: purchaseItems(purchase) }
}

// Restoring keeps the ORIGINAL creator (issue #106); the purchase id lets
// Firestore rules verify that creator against itemCreators and require the
// purchase itself to be deleted in the same batch/transaction.
export function restoredItemData(item: ShopItem, purchaseId: string): Snapshot {
  const [snapshot] = snapshotPurchaseItems([item])
  const { id: _id, ...rest } = snapshot
  return { ...rest, restoredFromPurchaseId: purchaseId }
}
