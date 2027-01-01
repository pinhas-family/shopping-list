// Reconciliation plan for the legacy/household data split (Ehud,
// 2026-12-27): while the app fell back to legacy mode, additions were
// written only to the flat legacy `items` collection, so the household
// main list shows fewer products than the legacy one. This pure planner
// computes the one-copy union by document id. It performs no writes;
// applying it to production data needs Ehud's separate approval, a
// private backup and a rollback path.
export interface ReconcileItem {
  id: string
  deleted?: boolean
  done?: boolean
  qty?: number
  [key: string]: unknown
}

export interface ReconcilePlan {
  /** Legacy-only documents to copy into the household, ids preserved. */
  copyFromLegacy: ReconcileItem[]
  /** Ids present in both copies whose fields differ. */
  conflicts: string[]
  /** Open items in the union (not deleted, not done). */
  unionOpen: number
}

export function planLegacyReconcile(
  householdItems: ReconcileItem[],
  legacyItems: ReconcileItem[],
): ReconcilePlan {
  const householdById = new Map(householdItems.map((i) => [i.id, i]))
  const copyFromLegacy = legacyItems.filter((i) => !householdById.has(i.id))
  const conflicts = legacyItems
    .filter((i) => {
      const h = householdById.get(i.id)
      return h && JSON.stringify(h) !== JSON.stringify(i)
    })
    .map((i) => i.id)
  const union = new Map<string, ReconcileItem>()
  for (const i of householdItems) union.set(i.id, i)
  for (const i of legacyItems) if (!union.has(i.id)) union.set(i.id, i)
  const unionOpen = [...union.values()].filter((i) => !i.deleted && !i.done).length
  return { copyFromLegacy, conflicts, unionOpen }
}
