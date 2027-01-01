import { normalizeItemName } from '../add-items/duplicate-merge'
import { itemCategory, itemName, purchaseSeconds, type Purchase } from '../../shared/model'

export interface HistorySuggestion {
  text: string
  cat: string
}

/**
 * Typing suggestions from purchase history (issue #3).
 * The caller passes only the signed-in user's current household purchases;
 * this helper never fetches anything and therefore cannot widen privacy.
 * A comma means the user is typing several items, so no single-item
 * suggestion is offered then.
 */
export function historySuggestions(
  purchases: Purchase[],
  queryText: string,
  limit = 6,
): HistorySuggestion[] {
  const rawQuery = String(queryText || '').trim()
  if (!rawQuery || rawQuery.includes(',')) return []
  const query = normalizeItemName(rawQuery)
  if (query.length < 2) return []

  const byName = new Map<string, HistorySuggestion & {
    count: number
    lastSeen: number
  }>()

  for (const purchase of purchases || []) {
    const seenAt = purchaseSeconds(purchase)
    for (const item of purchase.items || []) {
      const text = itemName(item).trim()
      const key = normalizeItemName(text)
      if (!key || !key.startsWith(query)) continue
      const existing = byName.get(key)
      if (existing) {
        existing.count += 1
        if (seenAt >= existing.lastSeen) {
          existing.text = text
          existing.cat = itemCategory(item)
          existing.lastSeen = seenAt
        }
      } else {
        byName.set(key, {
          text,
          cat: itemCategory(item),
          count: 1,
          lastSeen: seenAt,
        })
      }
    }
  }

  return [...byName.values()]
    .sort((a, b) =>
      b.count - a.count ||
      b.lastSeen - a.lastSeen ||
      a.text.localeCompare(b.text, 'he'))
    .slice(0, Math.max(0, limit))
    .map(({ text, cat }) => ({ text, cat }))
}
