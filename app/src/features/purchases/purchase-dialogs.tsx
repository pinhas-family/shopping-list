import { PopupHead } from '../../shared/ui/dialog'
import { itemName, type Purchase, type ShopItem } from '../../shared/model'
import { qtyLabel } from '../add-items/voice-split'

export function FinishPurchaseDialog(props: {
  doneCount: number
  onClose: () => void
  onFinish: () => void
}) {
  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="verify card" role="dialog" aria-modal="true"
        aria-labelledby="finishTitle" onClick={(e) => e.stopPropagation()}>
        <PopupHead id="finishTitle" title="סיום קנייה" onClose={props.onClose} />
        <p className="muted">רק הפריטים שסומנו כנקנו יעברו להיסטוריה. השאר יישארו ברשימה.</p>
        <div className="verify-actions">
          <button type="button" className="ghost-btn" onClick={props.onClose}>ביטול</button>
          <button type="button" className="primary" onClick={props.onFinish}>
            שמירת קנייה ({props.doneCount})
          </button>
        </div>
      </div>
    </div>
  )
}

export function CopyPurchaseDialog(props: {
  onClose: () => void
  onCopy: () => void
}) {
  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="verify card" role="dialog" aria-modal="true"
        aria-labelledby="copyTitle" onClick={(e) => e.stopPropagation()}>
        <PopupHead id="copyTitle" title="להעתיק את הפריטים לרשימה?" onClose={props.onClose} />
        <div className="verify-actions">
          <button type="button" className="ghost-btn" onClick={props.onClose}>ביטול</button>
          <button type="button" className="primary" onClick={props.onCopy}>העתקה</button>
        </div>
      </div>
    </div>
  )
}

export function PurchaseHistorySection(props: {
  history: Purchase[]
  archived: boolean
  whoName: (email: string | null | undefined) => string
  onCopy: (purchase: Purchase) => void
}) {
  if (!props.history.length) return null
  return (
    <details className="trash">
      <summary>היסטוריית קניות ({props.history.length})</summary>
      <div className="card">
        <ul className="plain-list">
          {props.history.map((p) => {
            const n = p.count || (p.items || []).length
            const when = p.createdAt && typeof p.createdAt === 'object' && p.createdAt.toDate
              ? p.createdAt.toDate().toLocaleString('he-IL',
                  { dateStyle: 'short', timeStyle: 'short' })
              : ''
            return (
              <li key={p.id} className="pitem">
                <span className="row-main">
                  <span className="ptitle">
                    {when ? when + ' · ' : ''}{n === 1 ? 'פריט אחד' : n + ' פריטים'}
                  </span>
                  {p.by && <span className="psub" style={{ display: 'block' }}>{props.whoName(p.by)}</span>}
                  <span className="pitems" style={{ display: 'block' }}>
                    {(p.items || []).map((it) =>
                      itemName(it) + (typeof it.qty === 'number' && it.qty !== 1 ? ` ×${it.qty}` : '')
                    ).join(', ')}
                  </span>
                </span>
                {!props.archived && (
                  <button type="button" className="rs"
                    onClick={() => props.onCopy(p)}>העתק לרשימה</button>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </details>
  )
}

export function RemovedItemsSection(props: {
  trashItems: ShopItem[]
  canRestore: (item: ShopItem) => boolean
  onRestore: (item: ShopItem) => void
}) {
  if (!props.trashItems.length) return null
  return (
    <details className="trash">
      <summary>🗑 הוסרו לאחרונה ({props.trashItems.length})</summary>
      <div className="card">
        <ul className="items">
          {props.trashItems.map((i) => (
            <li key={i.id} className="item gone">
              <span className="item-main">
                <span className="item-name">
                  {itemName(i)}{qtyLabel(i.qty) ? ' ' + qtyLabel(i.qty) : ''}
                </span>
                {i.pendingSync && (
                  <span className="item-meta"><span className="sync-wait" role="status" aria-label="מחכה לסנכרון">🕐 מחכה לסנכרון</span></span>
                )}
              </span>
              <button type="button" className="rs"
                disabled={!props.canRestore(i)}
                title="רק מי שהוסיף את הפריט יכול לשחזר אותו"
                onClick={() => props.onRestore(i)}>שחזר</button>
            </li>
          ))}
        </ul>
      </div>
      <div className="sub" style={{ margin: '6px 4px' }}>פריטים שהוסרו נשמרים 30 יום.</div>
    </details>
  )
}
