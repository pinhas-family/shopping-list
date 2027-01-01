export function BasketIcon() {
  return (
    <span className="shop-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
        strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10h18l-2 9H5zM7 10l3-6m7 6-3-6m-3 9v3m4-3v3" />
      </svg>
    </span>
  )
}

export function PersonalButton({ myName, onPersonal }: {
  myName: string
  onPersonal: () => void
}) {
  return (
    <button type="button" className="personal-btn"
      aria-label={`האזור האישי שלי, מחובר כ${myName}`}
      onClick={onPersonal}>
      <span className="personal-avatar" aria-hidden="true">{(myName || '?').trim().charAt(0)}</span>
      <span className="personal-btn-text">
        <span className="personal-btn-name">{myName}</span>
        <span className="personal-btn-sub">האזור האישי שלי</span>
      </span>
    </button>
  )
}

export function AppHeader({ householdName, myName, onPersonal }: {
  householdName: string
  myName: string
  onPersonal: () => void
}) {
  return (
    <header className="app-header">
      <div className="shop-title">
        <BasketIcon />
        <div><h1>רשימת קניות</h1><div className="sub">{householdName}</div></div>
      </div>
      <PersonalButton myName={myName} onPersonal={onPersonal} />
    </header>
  )
}
