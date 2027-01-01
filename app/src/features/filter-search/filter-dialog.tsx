import { PopupHead } from '../../shared/ui/dialog'
import { DEFAULT_CATEGORY_FILTERS } from './filter-search'

export function FilterDialog(props: {
  sortByDate: boolean
  categoryOptions: string[]
  categoryFilters: string[]
  addedByOptions: { key: string; label: string; username: string }[]
  effectiveAddedByFilters: string[]
  onClose: () => void
  onSortByDate: (v: boolean) => void
  onToggleCategory: (category: string) => void
  onTogglePerson: (key: string) => void
  onClear: () => void
}) {
  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="verify card filter-popup" role="dialog" aria-modal="true"
        aria-labelledby="filterTitle" onClick={(e) => e.stopPropagation()}>
        <PopupHead id="filterTitle" title="פילטר" onClose={props.onClose} />
        <div className="filter-sec">מיון <span className="filter-hint">(לפי תאריך יעד: מהדחוף לרחוק)</span></div>
        <div className="filter-chips" role="group" aria-label="מיון">
          <button type="button"
            className={'filter-chip' + (!props.sortByDate ? ' on' : '')}
            aria-pressed={!props.sortByDate}
            onClick={() => props.onSortByDate(false)}>
            {!props.sortByDate && <span aria-hidden="true">✓</span>}רגיל
          </button>
          <button type="button"
            className={'filter-chip' + (props.sortByDate ? ' on' : '')}
            aria-pressed={props.sortByDate}
            onClick={() => props.onSortByDate(true)}>
            {props.sortByDate && <span aria-hidden="true">✓</span>}לפי תאריך יעד
          </button>
        </div>
        <div className="filter-sec">קטגוריות <span className="filter-hint">(אפשר לבחור כמה; משאלות לב כבויות כברירת מחדל)</span></div>
        <div className="filter-chips" role="group" aria-label="קטגוריות">
          {props.categoryOptions.map((category) => {
            const selected = props.categoryFilters.includes(category)
            return (
              <button key={category} type="button"
                className={'filter-chip' + (selected ? ' on' : '')}
                aria-pressed={selected}
                onClick={() => props.onToggleCategory(category)}>
                {selected && <span aria-hidden="true">✓</span>}{category}
              </button>
            )
          })}
        </div>
        <div className="filter-sec">לפי מי הוסיף <span className="filter-hint">(אפשר לבחור כמה)</span></div>
        <div className="filter-chips" role="group" aria-label="לפי מי הוסיף">
          {props.addedByOptions.map(({ key, label, username }) => {
            const selected = props.effectiveAddedByFilters.includes(key)
            return (
              <button key={key} type="button"
                className={'filter-chip filter-chip-person' + (selected ? ' on' : '')}
                aria-pressed={selected}
                onClick={() => props.onTogglePerson(key)}>
                {selected && <span aria-hidden="true">✓</span>}
                <span className="filter-person-name">{label}</span>
                {username && <span className="filter-person-username" dir="ltr">{username}</span>}
              </button>
            )
          })}
        </div>
        <div className="verify-actions">
          <button type="button" className="ghost-btn" onClick={props.onClear}>נקה פילטר</button>
          <button type="button" className="primary" onClick={props.onClose}>הצגת פריטים</button>
        </div>
      </div>
    </div>
  )
}

export { DEFAULT_CATEGORY_FILTERS }
