export function ActionsMenu(props: {
  open: boolean
  isManager: boolean
  manageLabel?: string
  showFeatureRequests: boolean
  archived: boolean
  armedClear: boolean
  doneCount: number
  onToggle: (open: boolean) => void
  onLists: () => void
  onManage: () => void
  onFeatureRequests: () => void
  onFinish: () => void
  onClear: () => void
}) {
  return (
    <details className="shop-actions" open={props.open}
      onToggle={(e) => props.onToggle(e.currentTarget.open)}>
      <summary><span aria-hidden="true">•••</span>פעולות נוספות</summary>
      <div className="shop-menu">
        <button type="button" onClick={props.onLists}>הרשימות שלי</button>
        {props.isManager && (
          <button type="button" className="menu-strong" onClick={props.onManage}>
            {props.manageLabel || 'ניהול משקי בית'}
          </button>
        )}
        {props.showFeatureRequests && (
          <button type="button" onClick={props.onFeatureRequests}>בקשת פיצ'ר</button>
        )}
        {!props.archived && (
          <button type="button" onClick={props.onFinish}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 10h18l-2 9H5zM7 10l3-6m7 6-3-6m-3 9v3m4-3v3" />
            </svg>
            סיום קנייה
          </button>
        )}
        <button type="button" className="danger" onClick={props.onClear}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 3v7m4-7v7" />
          </svg>
          {props.armedClear ? `להסיר ${props.doneCount}? לחצו שוב` : 'ניקוי פריטים שנקנו'}
        </button>
      </div>
    </details>
  )
}
