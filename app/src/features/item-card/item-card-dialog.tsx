import { PopupHead } from '../../shared/ui/dialog'
import { formatDate } from '../../shared/date'
import { CATEGORIES, itemCategory, itemName, type ShopItem } from '../../shared/model'
import { Combo } from '../../shared/ui/combo'
import { formatQty } from '../add-items/duplicate-merge'
import { timestampDate, type ItemCardSummary } from './item-card'

export function ItemCardDialog(props: {
  item: ShopItem
  summary: ItemCardSummary
  whoName: (email: string | null | undefined) => string
  onClose: () => void
  onUpdate: (item: ShopItem, data: Record<string, unknown>) => void
}) {
  return (
    <div className="overlay item-card-overlay" onClick={props.onClose}>
      <div className="verify card item-card-popup" role="dialog" aria-modal="true"
        aria-labelledby="itemCardTitle" onClick={(e) => e.stopPropagation()}>
        <PopupHead id="itemCardTitle" title={`כרטיס פריט: ${itemName(props.item)}`}
          onClose={props.onClose} />
        <div className="item-card-hero">
          <strong>{itemName(props.item)}</strong>
          <span>{itemCategory(props.item)}</span>
        </div>
        <dl className="item-card-grid">
          <div><dt>קטגוריה</dt><dd>
            <Combo label="קטגוריה" title="בחירת קטגוריה" className="item-card-category"
              value={itemCategory(props.item)}
              options={CATEGORIES.map((c) => ({ value: c, label: c }))}
              onChange={(cat) => props.onUpdate(props.item, { cat })} />
          </dd></div>
          <div><dt>כמות נוכחית</dt><dd>{formatQty(props.item.qty)}</dd></div>
          <div>
            <dt>מי הוסיף</dt>
            <dd>{props.item.createdBy ? props.whoName(props.item.createdBy) : 'לא ידוע'}</dd>
          </div>
          <div><dt>מתי נוסף</dt><dd>{formatDate(timestampDate(props.item.createdAt))}</dd></div>
          <div>
            <dt>כמות כוללת שנקנתה</dt>
            <dd>{formatQty(props.summary.totalQty)}</dd>
          </div>
          <div>
            <dt>קנייה אחרונה</dt>
            <dd>{props.summary.lastPurchase
              ? formatDate(props.summary.lastPurchase.date)
              : 'אין עדיין'}</dd>
          </div>
        </dl>
        <section className="item-card-history" aria-labelledby="itemCardHistoryTitle">
          <h4 id="itemCardHistoryTitle">היסטוריית קניות</h4>
          {props.summary.entries.length ? (
            <ul>
              {props.summary.entries.map((entry) => (
                <li key={entry.purchaseId}>
                  <span>
                    <strong>{formatDate(entry.date)}</strong>
                    <small>
                      {[entry.by ? props.whoName(entry.by) : '', entry.listName || '']
                        .filter(Boolean).join(' · ') || 'קנייה ממשק הבית שלי'}
                    </small>
                  </span>
                  <span className="item-card-qty">×{formatQty(entry.qty)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="item-card-empty">
              עוד אין קניות של הפריט הזה בהיסטוריה של משק הבית שלי.
            </p>
          )}
        </section>
        <div className="verify-actions">
          <button type="button" className="primary"
            onClick={props.onClose}>סגירה</button>
        </div>
      </div>
    </div>
  )
}
