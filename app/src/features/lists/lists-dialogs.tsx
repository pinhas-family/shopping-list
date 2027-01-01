import type { FormEvent, ReactNode } from 'react'
import { PopupHead } from '../../shared/ui/dialog'

export function ListsDialog(props: {
  activeRows: ReactNode
  archivedRows: ReactNode
  hasArchived: boolean
  onClose: () => void
  onNewList: () => void
}) {
  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="verify card lists-popup" role="dialog" aria-modal="true"
        aria-labelledby="listsTitle" onClick={(e) => e.stopPropagation()}>
        <PopupHead id="listsTitle" title="הרשימות" onClose={props.onClose} />
        <p className="lists-intro">לחצו על רשימה כדי לעבור אליה.</p>
        <div className="lists-sec">פעילות</div>
        <ul className="plain-list lists-list">{props.activeRows}</ul>
        {props.hasArchived && (
          <>
            <div className="lists-sec">בארכיון</div>
            <ul className="plain-list lists-list">{props.archivedRows}</ul>
          </>
        )}
        <div className="verify-actions">
          <button type="button" className="primary new-list-btn"
            onClick={props.onNewList}>＋ רשימה חדשה</button>
        </div>
      </div>
    </div>
  )
}

export function NewListDialog(props: {
  value: string
  onValue: (v: string) => void
  onClose: () => void
  onSubmit: (e: FormEvent) => void
}) {
  return (
    <div className="overlay" onClick={props.onClose}>
      <form className="verify card" role="dialog" aria-modal="true"
        aria-labelledby="newListTitle" onClick={(e) => e.stopPropagation()} onSubmit={props.onSubmit}>
        <PopupHead id="newListTitle" title="רשימה חדשה" onClose={props.onClose} />
        <input className="text-input" value={props.value} maxLength={40}
          placeholder="שם הרשימה (למשל: קניות לשבת)" aria-label="שם רשימה חדשה"
          onChange={(e) => props.onValue(e.target.value)} required />
        <div className="verify-actions">
          <button type="button" className="ghost-btn" onClick={props.onClose}>ביטול</button>
          <button type="submit" className="primary">יצירה</button>
        </div>
      </form>
    </div>
  )
}

export function RenameListDialog(props: {
  value: string
  onValue: (v: string) => void
  onClose: () => void
  onSubmit: (e: FormEvent) => void
}) {
  return (
    <div className="overlay" onClick={props.onClose}>
      <form className="verify card" role="dialog" aria-modal="true"
        aria-labelledby="renameTitle" onClick={(e) => e.stopPropagation()} onSubmit={props.onSubmit}>
        <PopupHead id="renameTitle" title="שם הרשימה" onClose={props.onClose} />
        <input className="text-input" value={props.value} maxLength={40}
          aria-label="שם חדש לרשימה" onChange={(e) => props.onValue(e.target.value)} required />
        <div className="verify-actions">
          <button type="button" className="ghost-btn" onClick={props.onClose}>ביטול</button>
          <button type="submit" className="primary">שמירה</button>
        </div>
      </form>
    </div>
  )
}
