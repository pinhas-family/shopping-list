import { MAIN_LIST, listName, type ShopList } from '../../shared/model'

export function itemCountLabel(n: number): string {
  return n === 1 ? 'פריט אחד' : `${n} פריטים`
}

export function listMeta(
  list: ShopList,
  whoName: (email: string | null | undefined) => string,
): string {
  const parts: string[] = []
  const t = list.createdAt
  const d = t && typeof t === 'object' && t.toDate
    ? t.toDate().toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' })
    : ''
  if (list.metaBackfilled) {
    if (list.createdBy) parts.push('שויך אל ' + whoName(list.createdBy) + (d ? ' ב־' + d : ''))
    else if (d) parts.push('תאריך שיוך: ' + d)
  } else {
    if (d) parts.push('נוצרה ב־' + d)
    if (list.createdBy) parts.push('על ידי ' + whoName(list.createdBy))
  }
  return parts.join(' · ')
}

export function sortedActiveArchivedLists(lists: ShopList[]): {
  activeLists: ShopList[]
  archivedLists: ShopList[]
} {
  const sorted = lists.slice().sort((a, b) => {
    const sa = a.createdAt && typeof a.createdAt === 'object' ? (a.createdAt.seconds || 9e9) : 9e9
    const sb = b.createdAt && typeof b.createdAt === 'object' ? (b.createdAt.seconds || 9e9) : 9e9
    return sa - sb
  })
  const mainDoc = sorted.find((l) => l.id === MAIN_LIST)
  return {
    activeLists: [mainDoc, ...sorted.filter((l) => l.id !== MAIN_LIST && !l.archived)]
      .filter((l): l is ShopList => Boolean(l && !l.archived)),
    archivedLists: sorted.filter((l) => l.archived),
  }
}

export function ListRow(props: {
  list: ShopList
  isArchived: boolean
  isCurrent: boolean
  openCount: number
  meta: string
  onSelect: (id: string) => void
  onRename: (list: ShopList) => void
  onArchive: (list: ShopList, archived: boolean) => void
}) {
  const { list: l } = props
  return (
    <li className={'lrow' + (props.isCurrent ? ' current' : '') + (props.isArchived ? ' archived' : '')}>
      <button type="button" className="lbody" aria-current={props.isCurrent ? 'true' : undefined}
        aria-label={`מעבר לרשימה ${listName(l)}`} onClick={() => props.onSelect(l.id)}>
        <span className="list-mark" aria-hidden="true">{props.isCurrent ? '✓' : '☰'}</span>
        <span className="list-text">
          <span className="lname">{listName(l)}</span>
          <span className="lmeta">{props.meta}</span>
        </span>
        <span className="list-count">{props.openCount ? itemCountLabel(props.openCount) : 'ריקה'}</span>
        {props.isCurrent && <span className="current-badge">נוכחית</span>}
      </button>
      <span className="list-actions">
        <button type="button" className="ibtn" aria-label="שינוי שם"
          onClick={() => props.onRename(l)}>✏️ שם</button>
        <button type="button" className="ibtn" aria-label={props.isArchived ? 'החזר לפעילה' : 'העבר לארכיון'}
          onClick={() => props.onArchive(l, !props.isArchived)}>{props.isArchived ? 'החזר' : 'ארכיון'}</button>
      </span>
    </li>
  )
}
