import { normalizeItemName, validQty } from '../add-items/duplicate-merge'
import { itemName, type Purchase, type ShopItem } from '../../shared/model'

export interface ItemPurchaseEntry {
  purchaseId: string
  qty: number
  by?: string
  listName?: string
  date: Date | null
}

export interface ItemCardSummary {
  entries: ItemPurchaseEntry[]
  totalQty: number
  lastPurchase: ItemPurchaseEntry | null
}

export function timestampDate(
  value: ShopItem['createdAt'] | Purchase['createdAt'],
): Date | null {
  if (!value) return null
  if (typeof value === 'number') {
    // Old records may carry seconds; current numeric timestamps are ms.
    const ms = value < 10_000_000_000 ? value * 1000 : value
    const date = new Date(ms)
    return Number.isNaN(date.getTime()) ? null : date
  }
  if (value.toDate) {
    const date = value.toDate()
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null
  }
  if (typeof value.seconds === 'number') {
    const date = new Date(value.seconds * 1000)
    return Number.isNaN(date.getTime()) ? null : date
  }
  return null
}

/**
 * Purchase history for one item. The caller passes only the current
 * household's purchases, so this never widens household privacy.
 * Matching uses the same normalization as duplicate merging (niqqud,
 * final letters and punctuation do not create a different product).
 */
export function summarizeItemPurchases(
  item: ShopItem,
  purchases: Purchase[],
): ItemCardSummary {
  const key = normalizeItemName(itemName(item))
  const entries: ItemPurchaseEntry[] = []

  for (const purchase of purchases || []) {
    const matching = (purchase.items || []).filter(
      (entry) => key && normalizeItemName(itemName(entry)) === key,
    )
    if (!matching.length) continue
    entries.push({
      purchaseId: purchase.id,
      qty: Math.round(
        matching.reduce((sum, entry) => sum + validQty(entry.qty), 0) * 100,
      ) / 100,
      by: purchase.by,
      listName: purchase.listName,
      date: timestampDate(purchase.createdAt),
    })
  }

  entries.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))
  return {
    entries,
    totalQty: Math.round(entries.reduce((sum, entry) => sum + entry.qty, 0) * 100) / 100,
    lastPurchase: entries[0] ?? null,
  }
}
