import { useEffect, useState, type FormEvent } from 'react'
import {
  collection, doc, getDocs, getDocsFromServer, onSnapshot, serverTimestamp, setDoc, writeBatch,
} from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { db, WORKER_URL } from '../../shared/firebase'
import { PopupHead } from '../../shared/ui/dialog'
import { Combo } from '../../shared/ui/combo'
import {
  displayUsername, hebrewName, householdNameKey, normalizeUsername, resetLinkErrorMessage,
  suggestUsername,
} from '../../shared/model'
import { presenceLabel, presenceStatus } from './presence'

export { WORKER_URL }

interface HouseholdRow { id: string; name: string; active?: boolean }
interface PersonRow { id: string; email: string; active?: boolean; pending?: boolean; displayName?: string; lastSeenAt?: unknown; role?: string }

export default function Management({ user, globalAdmin, ownHousehold, showToast }: {
  user: User
  // Global admin (Ehud only) manages every household. A household
  // manager (owner role, e.g. Talmor / Roey) manages only their own.
  globalAdmin: boolean
  ownHousehold: { id: string; name: string } | null
  showToast: (msg: string) => void
}) {
  const [households, setHouseholds] = useState<HouseholdRow[]>([])
  const [loading, setLoading] = useState(globalAdmin)
  const [error, setError] = useState('')
  const [newName, setNewName] = useState('')
  const [selected, setSelected] = useState<HouseholdRow | null>(null)
  const [people, setPeople] = useState<PersonRow[]>([])
  const [first, setFirst] = useState('')
  const [family, setFamily] = useState('')
  const [username, setUsername] = useState('')
  const [role, setRole] = useState('member')
  const [busy, setBusy] = useState('')
  const [reset, setReset] = useState<{ email: string; link: string } | null>(null)
  const [loginCode, setLoginCode] = useState<{ email: string; code: string } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [globalAdminIds, setGlobalAdminIds] = useState<Record<string, boolean>>({})

  async function loadHouseholds() {
    setLoading(true); setError('')
    try {
      const snap = await getDocs(collection(db, 'households'))
      setHouseholds(snap.docs.map((d) => ({
        id: d.id, name: d.data().name || d.id, active: d.data().active,
      })))
    } catch {
      setError('טעינת משקי הבית נכשלה. ייתכן שנדרשת כניסה מחדש.')
    } finally { setLoading(false) }
  }

  useEffect(() => {
    if (globalAdmin) void loadHouseholds()
    else if (ownHousehold) loadPeople({ ...ownHousehold, active: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globalAdmin, ownHousehold?.id])

  function loadPeople(h: HouseholdRow) {
    if (selected?.id !== h.id) setPeople([])
    setSelected(h); setError('')
  }

  // Presence updates itself in real time: listen to the selected
  // household's members/invites, no refresh button needed. The clock
  // tick also turns "connected now" into "seen recently" by itself
  // when the heartbeat stops, even without a new write.
  // Opening this screen (or returning to the app) also forces one
  // server read: after the phone slept, the first listener snapshot
  // can come from the persistent cache and the connection can stay
  // stale, which used to need a manual pull-to-refresh.
  useEffect(() => {
    if (!selected) return
    const hid = selected.id
    let alive = true
    let members: PersonRow[] = []
    let invites: PersonRow[] = []
    const combine = () => { if (alive) setPeople([...members, ...invites]) }
    const mapMembers = (docs: { id: string; data: () => Record<string, unknown> }[]) =>
      docs.map((d) => ({
        id: d.id, email: String(d.data().emailLower || d.id),
        active: d.data().active as boolean | undefined,
        displayName: (d.data().displayName as string) || undefined,
        lastSeenAt: d.data().lastSeenAt,
        role: String(d.data().role || 'member'),
      }))
    const mapInvites = (docs: { id: string; data: () => Record<string, unknown> }[]) =>
      docs
        .filter((d) => d.data().status === 'pending')
        .map((d) => ({ id: d.id, email: String(d.data().emailLower || ''), pending: true }))
    let unsubs: (() => void)[] = []
    let retry: number | undefined
    const refreshFromServer = async () => {
      try {
        const [memSnap, invSnap] = await Promise.all([
          getDocsFromServer(collection(db, 'households', hid, 'members')),
          getDocsFromServer(collection(db, 'households', hid, 'invites')),
        ])
        if (!alive) return
        // An empty server answer never wipes what the listener shows;
        // the listener remains the source for removals.
        if (memSnap.docs.length) members = mapMembers(memSnap.docs)
        if (invSnap.docs.length) invites = mapInvites(invSnap.docs)
        setNow(Date.now())
        setError('')
        combine()
      } catch { /* offline/stale connection: listener data stays */ }
    }
    const subscribe = () => {
      const fail = () => {
        if (!alive) return
        setError('טעינת האנשים נכשלה.')
        // A listener error kills that listener for good; resubscribe
        // and re-read from the server instead of waiting for a reload.
        if (retry === undefined) {
          retry = window.setTimeout(() => {
            retry = undefined
            unsubs.forEach((u) => u())
            subscribe()
            void refreshFromServer()
          }, 5_000)
        }
      }
      unsubs = [
        onSnapshot(collection(db, 'households', hid, 'members'),
          (snap) => { members = mapMembers(snap.docs); combine() }, fail),
        onSnapshot(collection(db, 'households', hid, 'invites'),
          (snap) => { invites = mapInvites(snap.docs); combine() }, fail),
      ]
    }
    subscribe()
    void refreshFromServer()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshFromServer()
    }
    const onWake = () => { void refreshFromServer() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onWake)
    window.addEventListener('online', onWake)
    const tick = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => {
      alive = false
      unsubs.forEach((u) => u())
      if (retry !== undefined) window.clearTimeout(retry)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onWake)
      window.removeEventListener('online', onWake)
      window.clearInterval(tick)
    }
  }, [selected?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Only a global admin may see/grant global-admin status. Household
  // managers never query admins/* and never get that option (issue #15).
  const memberIds = people.filter((p) => !p.pending).map((p) => p.id).join(',')
  useEffect(() => {
    if (!globalAdmin || !memberIds) { setGlobalAdminIds({}); return }
    const unsubs = memberIds.split(',').map((uid) => onSnapshot(
      doc(db, 'admins', uid),
      (snap) => setGlobalAdminIds((prev) => ({
        ...prev, [uid]: snap.exists() && snap.data().active === true,
      })),
      () => setGlobalAdminIds((prev) => ({ ...prev, [uid]: false }))))
    return () => unsubs.forEach((u) => u())
  }, [globalAdmin, memberIds])

  async function changePermission(person: PersonRow, next: string) {
    if (!selected || person.pending) return
    if (person.id === user.uid) {
      showToast('אי אפשר לשנות כאן את ההרשאה של עצמך')
      return
    }
    if (next === 'global-admin' && !globalAdmin) {
      showToast('רק אדמין כללי יכול להפוך מישהו לאדמין')
      return
    }
    if (!['member', 'owner', 'global-admin'].includes(next)) return
    setBusy('permission:' + person.id); setError('')
    try {
      const batch = writeBatch(db)
      batch.update(doc(db, 'households', selected.id, 'members', person.id), {
        role: next === 'member' ? 'member' : 'owner',
      })
      if (globalAdmin) {
        batch.set(doc(db, 'admins', person.id), {
          active: next === 'global-admin', minAuthTime: 0,
        }, { merge: true })
      }
      await batch.commit()
      showToast('ההרשאה עודכנה')
    } catch { showToast('שינוי ההרשאה נכשל') }
    finally { setBusy('') }
  }

  async function createHousehold(e: FormEvent) {
    e.preventDefault()
    const name = newName.trim()
    let key: string
    try { key = householdNameKey(name) } catch { setError('שם משק הבית אינו תקין.'); return }
    setBusy('household'); setError('')
    const hid = crypto.randomUUID ? crypto.randomUUID() : 'hh-' + Date.now()
    try {
      const batch = writeBatch(db)
      batch.set(doc(db, 'householdNames', key), { householdId: hid, createdAt: serverTimestamp() })
      batch.set(doc(db, 'households', hid), {
        name, nameKey: key, active: true, createdByUid: user.uid, createdAt: serverTimestamp(),
      })
      await batch.commit()
      setNewName('')
      showToast('משק הבית נוצר')
      await loadHouseholds()
      loadPeople({ id: hid, name, active: true })
    } catch { setError('היצירה נכשלה. ייתכן ששם משק הבית כבר קיים.') }
    finally { setBusy('') }
  }

  function suggest(firstValue: string, familyValue: string) {
    const u = suggestUsername(firstValue, familyValue)
    if (u) setUsername(u)
  }

  async function createAccount(e: FormEvent) {
    e.preventDefault()
    if (!selected) return
    const email = normalizeUsername(username)
    if (!email) { showToast('שם כניסה אינו תקין'); return }
    setBusy('account')
    try {
      const token = await user.getIdToken()
      const res = await fetch(WORKER_URL + '/create-user', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({ email, householdId: selected.id }),
      })
      if (!res.ok) { showToast('יצירת החשבון נכשלה'); return }
      const account = await res.json().catch(() => ({})) as { uid?: string }
      await setDoc(doc(collection(db, 'households', selected.id, 'invites')), {
        // Issue #104: address the invite by uid so a later verified real
        // email does not hide it; emailLower stays for display/legacy.
        ...(account.uid ? { uid: account.uid } : {}),
        emailLower: email, role, householdName: selected.name, status: 'pending',
        expiresAt: new Date(Date.now() + 7 * 86400000), createdAt: serverTimestamp(),
        createdByUid: user.uid,
      })
      showToast('החשבון נוצר וההזמנה ממתינה')
      setFirst(''); setFamily(''); setUsername('')
    } catch { showToast('יצירת החשבון נכשלה') }
    finally { setBusy('') }
  }

  async function makeResetLink(email: string) {
    if (!selected) return
    setBusy('reset:' + email)
    try {
      const token = await user.getIdToken()
      const res = await fetch(WORKER_URL + '/reset-link', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({ email, householdId: selected.id }),
      })
      if (!res.ok) { showToast(resetLinkErrorMessage(res.status)); return }
      const data = await res.json() as { link?: string }
      if (data.link) setReset({ email, link: data.link })
      else showToast('יצירת הקישור נכשלה')
    } catch { showToast('יצירת הקישור נכשלה') }
    finally { setBusy('') }
  }

  // One-time login code: no password at all. Sent privately by WhatsApp;
  // the link prefills the username and opens code mode.
  async function makeLoginCode(email: string) {
    if (!selected) return
    setBusy('code:' + email)
    try {
      const token = await user.getIdToken()
      const res = await fetch(WORKER_URL + '/login-code/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({ email, householdId: selected.id }),
      })
      const data = await res.json().catch(() => ({})) as { code?: string }
      if (!res.ok || !data.code) { showToast('יצירת הקוד נכשלה'); return }
      setLoginCode({ email, code: data.code })
    } catch { showToast('יצירת הקוד נכשלה') }
    finally { setBusy('') }
  }

  function sendCodeWhatsApp() {
    if (!loginCode) return
    const link = window.location.origin + '/?login=code&u=' +
      encodeURIComponent(displayUsername(loginCode.email)) +
      '&c=' + encodeURIComponent(loginCode.code)
    const text = 'היי, הנה קישור כניסה לאפליקציית רשימת הקניות, בלי סיסמה.\n' +
      'שם כניסה: ' + displayUsername(loginCode.email) +
      '\nפותחים את הקישור ולוחצים כניסה, השם והקוד כבר ממולאים: ' + link +
      '\nהקוד חד־פעמי ותקף 48 שעות. לא מעבירים את הקישור לאף אחד.'
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank')
  }

  function sendWhatsApp() {
    if (!reset) return
    const text = 'היי, פתחתי לך חשבון באפליקציית רשימת הקניות.\nשם משתמש: ' + reset.email +
      '\nלהגדרת סיסמה אישית פתחו את הקישור (חד־פעמי):\n' + reset.link +
      '\nאחרי הגדרת הסיסמה נכנסים כאן: https://pinhas-shopping.pages.dev/'
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank')
  }

  return (
    <>
      {globalAdmin && (<>
      <section className="card compact-card">
        <h3>פתיחת משק בית חדש</h3>
        <form className="inline-form" onSubmit={createHousehold}>
          <input className="text-input" value={newName} maxLength={60}
            placeholder="שם משק הבית (ייחודי)" aria-label="שם משק הבית"
            onChange={(e) => setNewName(e.target.value)} required />
          <button className="primary small-btn" disabled={busy === 'household'}>יצירה</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      <section className="card compact-card">
        <h3>משקי הבית</h3>
        <p className="muted small">כאן מנהלים אנשים והזמנות. רשימות של משקי בית אחרים לא נראות כאן.</p>
        {loading && <p className="muted">טוען…</p>}
        {!loading && !households.length && <p className="muted">אין עדיין משקי בית.</p>}
        <ul className="plain-list">
          {households.map((h) => (
            <li key={h.id} className="plain-row">
              <span className="row-main">
                <strong>{h.name}</strong>
                <span className="muted small">{h.active ? 'פעיל' : 'מושבת'}</span>
              </span>
              <button type="button" className="ghost-btn small-btn"
                onClick={() => loadPeople(h)}>אנשים והזמנות</button>
            </li>
          ))}
        </ul>
      </section>
      </>)}

      {selected && (
        <section className="card compact-card">
          <h3>אנשים והזמנות — {selected.name}</h3>
          <p className="muted small">מי מחובר במשק הבית הזה. מתעדכן אוטומטית.</p>
          {!people.length && <p className="muted">טוען או שאין עדיין אנשים.</p>}
          <ul className="plain-list">
            {people.map((p) => (
              <li key={p.id} className="plain-row">
                <span className="row-main">
                  <strong>{p.displayName || hebrewName(p.email)}</strong>
                  <span className="muted small" dir="ltr">{displayUsername(p.email)}</span>
                  <span className="muted small">
                    {p.pending ? 'הזמנה ממתינה' : p.active === false ? 'מושבת' : 'במשק הבית'}
                  </span>
                  <span className={'small presence-status presence-' +
                    (p.pending ? 'never' : presenceStatus(p.lastSeenAt, now))}>
                    <span aria-hidden="true">● </span>
                    {p.pending ? 'טרם נכנס לאפליקציה' : presenceLabel(p.lastSeenAt, now)}
                  </span>
                  {!p.pending && p.active !== false && p.id === user.uid && (
                    <span className="muted small">ההרשאה שלך</span>
                  )}
                </span>
                {p.email && (
                  <span className="person-actions">
                    <button type="button" className="ghost-btn small-btn"
                      disabled={busy === 'code:' + p.email}
                      onClick={() => void makeLoginCode(p.email)}>
                      קוד כניסה
                    </button>
                    <button type="button" className="ghost-btn small-btn"
                      disabled={busy === 'reset:' + p.email}
                      onClick={() => void makeResetLink(p.email)}>
                      איפוס סיסמה
                    </button>
                  </span>
                )}
                {!p.pending && p.active !== false && p.id !== user.uid && (
                  <span className="combo-field permission-field">
                        <span>הרשאה</span>
                        <Combo
                          label={'הרשאה של ' + (p.displayName || hebrewName(p.email))}
                          title={'הרשאה של ' + (p.displayName || hebrewName(p.email))}
                          value={globalAdmin && globalAdminIds[p.id]
                            ? 'global-admin' : (p.role === 'owner' ? 'owner' : 'member')}
                          options={[
                            { value: 'member', label: 'חבר רגיל',
                              hint: 'רואה ומשנה את רשימות הבית' },
                            { value: 'owner', label: 'מנהל משק בית',
                              hint: 'מנהל אנשים והזמנות רק בבית הזה' },
                            ...(globalAdmin ? [{
                              value: 'global-admin', label: 'אדמין כללי',
                              hint: 'מנהל את כל משקי הבית',
                            }] : []),
                          ]}
                          onChange={(next) => void changePermission(p, next)} />
                  </span>
                )}
              </li>
            ))}
          </ul>

          <form className="stack-form" onSubmit={createAccount}>
            <h4>יצירת חשבון והזמנה</h4>
            <div className="two-cols">
              <label>שם פרטי באנגלית
                <input className="text-input" dir="ltr" placeholder="anava" value={first}
                  onChange={(e) => { setFirst(e.target.value); suggest(e.target.value, family) }} />
              </label>
              <label>שם משפחה באנגלית
                <input className="text-input" dir="ltr" placeholder="klinger" value={family}
                  onChange={(e) => { setFamily(e.target.value); suggest(first, e.target.value) }} />
              </label>
            </div>
            <label>שם כניסה (נוצר אוטומטית, אפשר לשנות)
              <input className="text-input" dir="ltr" placeholder="anava.klinger"
                value={username} onChange={(e) => setUsername(e.target.value)} required />
            </label>
            <div className="combo-field">
              <span>מה מותר לו בבית</span>
              <Combo label="מה מותר לו בבית" title="מה מותר לו בבית" value={role}
                options={[
                  { value: 'member', label: 'לראות ולשנות את הרשימות' },
                  { value: 'owner', label: 'גם לנהל את הבית' },
                ]}
                onChange={setRole} />
            </div>
            <button className="primary big" disabled={busy === 'account'}>
              {busy === 'account' ? 'יוצר…' : 'יצירת חשבון והזמנה'}
            </button>
          </form>
          <p className="muted small">קישור האיפוס חד־פעמי ומוגבל בזמן. שולחים אותו לאדם עצמו בלבד, לא לקבוצה.</p>
        </section>
      )}

      {loginCode && (
        <div className="overlay" onClick={() => setLoginCode(null)}>
          <div className="verify card" role="dialog" aria-modal="true"
            aria-labelledby="loginCodeTitle" onClick={(e) => e.stopPropagation()}>
            <PopupHead id="loginCodeTitle" title="קוד כניסה חד־פעמי" onClose={() => setLoginCode(null)} />
            <p className="muted small">עבור <span dir="ltr">{displayUsername(loginCode.email)}</span>. הקוד תקף 48 שעות, חד־פעמי, בלי סיסמה. הקישור ממלא שם וקוד, אז שולחים רק בפרטי לאדם עצמו, לא לקבוצה ולא מעבירים הלאה.</p>
            <div className="code-big" dir="ltr" aria-label="קוד כניסה">{loginCode.code}</div>
            <div className="verify-actions">
              <button type="button" className="ghost-btn" onClick={() => setLoginCode(null)}>סגירה</button>
              <button type="button" className="ghost-btn" onClick={() => {
                void navigator.clipboard?.writeText(loginCode.code)
                  .then(() => showToast('הקוד הועתק'))
                  .catch(() => showToast('ההעתקה נכשלה'))
              }}>העתקה</button>
              <button type="button" className="primary" onClick={sendCodeWhatsApp}>שליחה בוואטסאפ</button>
            </div>
          </div>
        </div>
      )}

      {reset && (
        <div className="overlay" onClick={() => setReset(null)}>
          <div className="verify card" role="dialog" aria-modal="true"
            aria-labelledby="resetTitle" onClick={(e) => e.stopPropagation()}>
            <PopupHead id="resetTitle" title="קישור איפוס סיסמה" onClose={() => setReset(null)} />
            <p className="muted small">עבור <span dir="ltr">{displayUsername(reset.email)}</span>. הקישור חד־פעמי, שלחו אותו לאדם עצמו בלבד.</p>
            <input className="text-input" dir="ltr" readOnly value={reset.link}
              aria-label="קישור לאיפוס סיסמה" onFocus={(e) => e.target.select()} />
            <div className="verify-actions">
              <button type="button" className="ghost-btn" onClick={() => setReset(null)}>סגירה</button>
              <button type="button" className="ghost-btn" onClick={() => {
                void navigator.clipboard?.writeText(reset.link)
                  .then(() => showToast('הקישור הועתק'))
                  .catch(() => showToast('ההעתקה נכשלה'))
              }}>העתקה</button>
              <button type="button" className="primary" onClick={sendWhatsApp}>שליחה בוואטסאפ</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
