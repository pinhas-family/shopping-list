import { PopupHead } from '../../shared/ui/dialog'
import {
  mergeVoiceItems, qtyLabel, removeVoiceItem, setVoiceQty, splitVoiceItem,
  type VoiceItem,
} from './voice-split'

export function VerifyDialog(props: {
  title: string
  items: VoiceItem[]
  onItems: (items: VoiceItem[]) => void
  onClose: () => void
  onConfirm: () => void
}) {
  const verifyUnclear = props.items.filter((i) => i.unclear).length
  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="verify card" role="dialog" aria-modal="true"
        aria-labelledby="verifyTitle" onClick={(e) => e.stopPropagation()}>
        <PopupHead id="verifyTitle" title={props.title} onClose={props.onClose} />
        <p className="muted verify-sub">
          פריטים בצהוב לא ברורים — מוצר אחד או כמה? אפשר למזג, לפצל, למחוק או לשנות כמות, ואז להוסיף הכול.
        </p>
        <div className="verify-chips">
          {props.items.map((item, idx) => (
            <div key={idx} className={item.unclear ? 'vchip unclear' : 'vchip'}>
              <span>
                {item.text}
                {qtyLabel(item.qty) && <span className="qtybadge">{qtyLabel(item.qty)}</span>}
              </span>
              {item.unclear && <span className="vwarn">לא ברור — מוצר אחד או כמה?</span>}
              <span className="vtools">
                <button type="button" disabled={idx >= props.items.length - 1}
                  onClick={() => props.onItems(mergeVoiceItems(props.items, idx))}>
                  מזג עם הבא
                </button>
                <button type="button" disabled={!item.text.includes(' ')}
                  onClick={() => props.onItems(splitVoiceItem(props.items, idx))}>
                  פצל למילים
                </button>
                <button type="button"
                  onClick={() => props.onItems(setVoiceQty(props.items, idx, (item.qty || 1) + 1))}>
                  כמות +
                </button>
                <button type="button"
                  onClick={() => props.onItems(setVoiceQty(props.items, idx, Math.max(0.5, (item.qty || 1) - 1)))}>
                  כמות −
                </button>
                <button type="button"
                  onClick={() => props.onItems(removeVoiceItem(props.items, idx))}>
                  מחק
                </button>
              </span>
            </div>
          ))}
        </div>
        <p className="muted verify-status" role="status" aria-live="polite">
          {props.items.length
            ? `${props.items.length} פריטים${verifyUnclear ? `, מתוכם ${verifyUnclear} לא ברורים (צהוב).` : ', הכול ברור.'}`
            : 'אין פריטים להוספה.'}
        </p>
        <div className="verify-actions">
          <button type="button" className="ghost-btn" onClick={props.onClose}>ביטול</button>
          <button type="button" className="primary verify-add"
            disabled={!props.items.length} onClick={props.onConfirm}>
            הוסף הכול
          </button>
        </div>
      </div>
    </div>
  )
}
