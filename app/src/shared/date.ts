import { timestampDate } from '../features/item-card/item-card'
import type { ShopItem } from './model'

export function todayString(now = new Date()): string {
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') +
    '-' + String(now.getDate()).padStart(2, '0')
}

export function formatDue(due: string): string {
  const [y, m, dd] = due.split('-').map(Number)
  return new Date(y, m - 1, dd).toLocaleDateString('he-IL',
    { weekday: 'short', day: 'numeric', month: 'numeric' })
}

export function formatDate(d: Date | null): string {
  return d
    ? d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' })
    : 'לא ידוע'
}

// Small date beside who added it (Ehud, 2026-12-28): היום / אתמול,
// otherwise a short d/m date (with year when it is not this year).
export function addedLabel(item: ShopItem, today = todayString()): string {
  const d = timestampDate(item.createdAt)
  if (!d) return ''
  const s = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
    '-' + String(d.getDate()).padStart(2, '0')
  if (s === today) return 'היום'
  const [ty, tm, td] = today.split('-').map(Number)
  const yesterday = new Date(ty, tm - 1, td - 1)
  const ys = yesterday.getFullYear() + '-' +
    String(yesterday.getMonth() + 1).padStart(2, '0') + '-' +
    String(yesterday.getDate()).padStart(2, '0')
  if (s === ys) return 'אתמול'
  return d.getDate() + '/' + (d.getMonth() + 1) +
    (d.getFullYear() === ty ? '' : '/' + d.getFullYear())
}
