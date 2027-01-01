import type { Invite } from '../../shared/model'

export function InvitesCard({ invites, onAccept }: {
  invites: Invite[]
  onAccept: (invite: Invite) => void
}) {
  if (!invites.length) return null
  return (
    <section className="card compact-card">
      <h3>הזמנות ממתינות</h3>
      {invites.map((inv) => (
        <div key={inv.id} className="plain-row">
          <span className="row-main">
            <strong>הוזמנת להצטרף למשק בית{inv.householdName ? ` ״${inv.householdName}״` : ''}</strong>
          </span>
          <button type="button" className="primary small-btn" onClick={() => onAccept(inv)}>
            אישור הצטרפות
          </button>
        </div>
      ))}
    </section>
  )
}
