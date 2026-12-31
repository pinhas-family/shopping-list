import { normalizeItemName } from '../add-items/duplicate-merge'
import {
  CATEGORIES, LEGACY_FAMILY_EMAILS, WISHES_CATEGORY, displayUsername,
  groupByCategory, itemCategory, itemName, resolveDisplayName,
  resolveLoginEmail, type ShopItem,
} from '../../shared/model'

// Wishes are a category, hidden by default (Ehud, 2026-12-26).
export const DEFAULT_CATEGORY_FILTERS = CATEGORIES.filter((c) => c !== WISHES_CATEGORY)

export interface FilterMember { uid: string; email: string }
export interface FilterUser { uid: string; email?: string | null }
export type FilterMode = 'household' | 'legacy' | null

export function sortItemsByDue(items: ShopItem[], sortByDate: boolean): ShopItem[] {
  return sortByDate
    ? items.slice().sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))
    : items
}

function canonicalCreatorEmail(raw: string | undefined): string {
  const v = resolveLoginEmail(raw || '') || String(raw || '').trim().toLowerCase()
  return v === 'ehud@pinhas.shoppinglist' ? 'ehud.pinhas2@gmail.com' : v
}

// Filter/search privacy: people, categories and results come only from
// items already loaded for the signed-in user's own household. A creator
// chip is shown only for an active member of that household (or the
// original legacy family), never merely because a creator string appears.
export function filterSearchView(args: {
  listItems: ShopItem[]
  doneItems: ShopItem[]
  householdMembers: FilterMember[]
  user: FilterUser | null
  mode: FilterMode
  profiles: Record<string, string>
  categoryFilters: string[]
  addedByFilters: string[]
  sortByDate: boolean
  searchText: string
}) {
  const {
    listItems, doneItems, householdMembers, user, mode, profiles,
    categoryFilters, addedByFilters, sortByDate, searchText,
  } = args
  // Filter by person, not account: merge true duplicates for one person,
  // keep different people sharing a display name separate.
  const creatorInfo = (item: ShopItem) => {
    const email = canonicalCreatorEmail(item.createdBy)
    const label = resolveDisplayName(email || item.createdBy, profiles) || 'לא ידוע'
    return {
      email, label, username: email ? displayUsername(email) : '',
      uid: item.createdByUid || '',
      labelKey: label.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase(),
    }
  }
  const householdMemberEmails = new Set(
    householdMembers.map((m) => canonicalCreatorEmail(m.email)).filter(Boolean))
  const householdMemberUids = new Set(householdMembers.map((m) => m.uid).filter(Boolean))
  if (mode === 'household' && user) {
    if (user.email) householdMemberEmails.add(canonicalCreatorEmail(user.email))
    if (user.uid) householdMemberUids.add(user.uid)
  }
  const legacyMemberEmails = new Set(LEGACY_FAMILY_EMAILS.map(canonicalCreatorEmail))
  const creatorBelongsToHousehold = (item: ShopItem) => {
    const info = creatorInfo(item)
    if (mode === 'legacy') return legacyMemberEmails.has(info.email)
    if (mode !== 'household') return false
    return Boolean(
      (info.uid && householdMemberUids.has(info.uid)) ||
      (info.email && householdMemberEmails.has(info.email)))
  }
  const openCreatorItems = listItems.filter((i) => !i.done &&
    (i.createdBy || i.createdByUid) && creatorBelongsToHousehold(i))
  const creatorGroups = (() => {
    const parent = openCreatorItems.map((_, idx) => idx)
    const find = (x: number): number => parent[x] === x ? x : (parent[x] = find(parent[x]))
    const union = (a: number, b: number) => { parent[find(a)] = find(b) }
    const infos = openCreatorItems.map(creatorInfo)
    const knownEmails = mode === 'legacy' ? legacyMemberEmails : householdMemberEmails
    for (let a = 0; a < infos.length; a++) for (let b = a + 1; b < infos.length; b++) {
      const x = infos[a], y = infos[b]
      const samePerson = Boolean(
        (x.uid && x.uid === y.uid) ||
        (x.email && x.email === y.email) ||
        (x.labelKey && x.labelKey === y.labelKey &&
          knownEmails.has(x.email) !== knownEmails.has(y.email)))
      if (samePerson) union(a, b)
    }
    const byRoot = new Map<number, number[]>()
    infos.forEach((_, idx) => {
      const root = find(idx)
      byRoot.set(root, [...(byRoot.get(root) || []), idx])
    })
    const keyByItemId = new Map<string, string>()
    const options = [...byRoot.values()].map((idxs) => {
      const members = idxs.map((idx) => infos[idx])
      const rep = members.find((m) => knownEmails.has(m.email)) ||
        members.find((m) => m.email === 'ehud.pinhas2@gmail.com') ||
        members.find((m) => m.username) || members[0]
      const key = 'person:' + (rep.email || rep.uid || rep.labelKey)
      idxs.forEach((idx) => keyByItemId.set(openCreatorItems[idx].id, key))
      return { key, label: rep.label, username: rep.username, labelKey: rep.labelKey }
    }).sort((a, b) => a.label.localeCompare(b.label, 'he') ||
      a.username.localeCompare(b.username))
    // Hebrew name only on the chip (Ehud, 2026-12-28). The small username
    // stays only when two different people in this household share the
    // same Hebrew name, so their chips can still be told apart.
    const labelCounts = new Map<string, number>()
    options.forEach((o) => labelCounts.set(o.labelKey, (labelCounts.get(o.labelKey) || 0) + 1))
    return {
      keyByItemId,
      options: options.map(({ key, label, username, labelKey }) => ({
        key, label, username: (labelCounts.get(labelKey) || 0) > 1 ? username : '',
      })),
    }
  })()
  const addedByOptions = creatorGroups.options
  const categoryOptions = CATEGORIES.filter((category) =>
    listItems.some((i) => !i.done && itemCategory(i) === category))
  const effectiveAddedByFilters = addedByFilters.filter((key) =>
    addedByOptions.some((option) => option.key === key))
  const categoryFilterIsDefault = categoryFilters.length === DEFAULT_CATEGORY_FILTERS.length &&
    DEFAULT_CATEGORY_FILTERS.every((c) => categoryFilters.includes(c))
  const filterActive = !categoryFilterIsDefault || effectiveAddedByFilters.length > 0 || !sortByDate
  const searchQuery = normalizeItemName(searchText)
  const matchesSearch = (i: ShopItem) => !searchQuery ||
    normalizeItemName(itemName(i)).includes(searchQuery)
  const filteredOpenItems = listItems.filter((i) => !i.done && matchesSearch(i) &&
    categoryFilters.includes(itemCategory(i)) &&
    (!effectiveAddedByFilters.length ||
      effectiveAddedByFilters.includes(creatorGroups.keyByItemId.get(i.id) || '')))
  const filteredDoneItems = doneItems.filter(matchesSearch)
  const openCategories = groupByCategory(sortItemsByDue(filteredOpenItems, sortByDate))
  return {
    addedByOptions, categoryOptions, effectiveAddedByFilters, filterActive,
    filteredOpenItems, filteredDoneItems, openCategories, searchQuery,
  }
}
