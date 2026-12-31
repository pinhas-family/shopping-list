import { DateCombo } from '../../shared/ui/combo'
import { addedLabel, formatDue } from '../../shared/date'
import { itemName, type ShopItem } from '../../shared/model'
import { formatQty } from '../add-items/duplicate-merge'

export function ItemRow(props: {
  item: ShopItem
  mayDelete: boolean
  countdown?: number
  today: string
  whoName: (email: string | null | undefined) => string
  onToggleDone: (item: ShopItem) => void
  onOpenCard: (id: string) => void
  onUpdate: (item: ShopItem, data: Record<string, unknown>) => void
  onChangeQty: (item: ShopItem, delta: number) => void
  onDelete: (item: ShopItem) => void
  onCancelDelete: (id: string) => void
}) {
  const { item } = props
  return (
    <li className={(item.done ? 'item done' : 'item') +
      (props.countdown ? ' deleting' : '')}>
      <button type="button" className="check"
        aria-label={item.done ? 'בטל סימון' : 'סמן כנקנה'}
        onClick={() => props.onToggleDone(item)}>{item.done ? '✓' : ''}</button>
      <span className="item-main">
        <button type="button" className="item-name item-name-btn"
          aria-label={`כרטיס פריט ${itemName(item)}`}
          onClick={() => props.onOpenCard(item.id)}>
          {itemName(item)}
        </button>
        <span className="item-meta">
          {item.pendingSync && (
            <span className="sync-wait" role="status" aria-label="מחכה לסנכרון">🕐 מחכה לסנכרון</span>
          )}
          {item.due && (
            <DateCombo label="תאריך יעד" title="לקנות עד מתי?" value={item.due}
              className={'due' + (!item.done && item.due < props.today ? ' late'
                : !item.done && item.due === props.today ? ' today' : '')}
              onChange={(due) => props.onUpdate(item, { due })}>
              לקנות עד {item.due === props.today ? 'היום' : formatDue(item.due)}
            </DateCombo>
          )}
          {addedLabel(item, props.today) && <span className="added">{addedLabel(item, props.today)}</span>}
          {item.createdBy && <span className="who">{props.whoName(item.createdBy)}</span>}
          {!props.mayDelete && <span className="delete-note">רק מי שהוסיף יכול למחוק</span>}
        </span>
      </span>
      <span className="qty">
        <button type="button" aria-label="הפחת כמות"
          disabled={!(typeof item.qty === 'number' && item.qty > 1)}
          onClick={() => props.onChangeQty(item, -1)}>−</button>
        <span className="qty-val" aria-label={`כמות ${formatQty(item.qty)}`}>{formatQty(item.qty)}</span>
        <button type="button" aria-label="הוסף כמות" onClick={() => props.onChangeQty(item, 1)}>+</button>
      </span>
      {props.mayDelete ? (props.countdown ? (
        <button type="button" className="del countdown"
          aria-label={`בטל מחיקה, נמחק בעוד ${props.countdown} שניות`}
          onClick={() => props.onCancelDelete(item.id)}>
          <span className="delete-undo-icon" data-testid="delete-undo-icon"
            data-icon="cancel-undo" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </span>
          <span className="delete-seconds" aria-hidden="true">{props.countdown}</span>
        </button>
      ) : (
        <button type="button" className="del"
          aria-label="מחק" onClick={() => props.onDelete(item)}>✕</button>
      )) : (
        <button type="button" className="del locked" disabled
          aria-label="מחיקה רק למי שהוסיף"
          title="רק מי שהוסיף את הפריט יכול למחוק אותו">🔒</button>
      )}
    </li>
  )
}
