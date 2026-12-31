// One modern popup header everywhere (Ehud, 2026-12-25): clear title and a
// big round close button in the same blue as the combo chevron.
export function PopupHead({ id, title, onClose }: {
  id: string
  title: string
  onClose: () => void
}) {
  return (
    <div className="popup-head">
      <h3 id={id}>{title}</h3>
      <button type="button" className="popup-close" aria-label="סגירת החלון"
        onClick={onClose}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
          strokeWidth="2.4" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  )
}
