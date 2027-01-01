import { useEffect, useState, type FormEvent } from 'react'
import {
  collection, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc,
} from 'firebase/firestore'
import { db } from '../../shared/firebase'
import { PopupHead } from '../../shared/ui/dialog'

// Feature requests are discussed inside one household only (issue #4).
// Requests, comments and votes live under households/{hid}; Firestore
// rules in draft enforce the same boundary. A manager decision only
// marks a request approved for transfer — creating the GitHub card is a
// deliberate manual step, never automatic.

export type FeatureRequestStatus = 'discussion' | 'approved' | 'rejected'

export interface FeatureRequest {
  id: string
  title?: string
  body?: string
  status?: FeatureRequestStatus
  votes?: Record<string, number>
  createdBy?: string
  createdByUid?: string
  createdByName?: string
  decidedByUid?: string
  createdAt?: { seconds?: number; toDate?: () => Date } | number
}

export interface FeatureComment {
  id: string
  text?: string
  createdBy?: string
  createdByUid?: string
  createdByName?: string
  createdAt?: { seconds?: number; toDate?: () => Date } | number
}

export function cleanFeatureText(input: string, max: number): string | null {
  const text = String(input || '').normalize('NFKC').trim().replace(/\s+/g, ' ')
  return text && text.length <= max ? text : null
}

export function voteCounts(request: FeatureRequest): { up: number; down: number } {
  let up = 0
  let down = 0
  Object.values(request.votes || {}).forEach((value) => {
    if (value === 1) up++
    else if (value === -1) down++
  })
  return { up, down }
}

export function statusLabel(status: FeatureRequestStatus | undefined): string {
  if (status === 'approved') return 'אושר להעברה'
  if (status === 'rejected') return 'לא אושר'
  return 'בדיון'
}

interface Props {
  householdId: string
  householdName: string
  uid: string
  email: string
  displayName: string
  isManager: boolean
  requests: FeatureRequest[]
  onClose: () => void
  onCreate: (title: string, body: string) => Promise<boolean>
  onVote: (request: FeatureRequest, value: 1 | -1) => void
  onDecision: (request: FeatureRequest, status: FeatureRequestStatus) => void
}

export function FeatureRequestsDialog(props: Props) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const cleanTitle = cleanFeatureText(title, 80)
    if (!cleanTitle || busy) return
    setBusy(true)
    const ok = await props.onCreate(cleanTitle, cleanFeatureText(body, 500) || '')
    setBusy(false)
    if (ok) { setTitle(''); setBody('') }
  }

  return (
    <div className="overlay" onClick={props.onClose}>
      <div className="verify card feature-popup" role="dialog" aria-modal="true"
        aria-labelledby="featureTitle" onClick={(e) => e.stopPropagation()}>
        <PopupHead id="featureTitle" title="בקשות פיצ'ר" onClose={props.onClose} />
        <p className="feature-hint">
          הדיון רק במשק הבית שלי{props.householdName ? ` (${props.householdName})` : ''}.
          משק בית אחר לא רואה בקשות, תגובות או הצבעות.
        </p>

        <form className="feature-form" onSubmit={submit}>
          <label className="field-label" htmlFor="featureRequestTitle">מה הייתם רוצים?</label>
          <input id="featureRequestTitle" className="text-input" value={title}
            maxLength={80} placeholder="למשל: חיפוש ברשימה" required
            onChange={(e) => setTitle(e.target.value)} />
          <label className="field-label" htmlFor="featureRequestBody">למה זה יעזור? (לא חובה)</label>
          <textarea id="featureRequestBody" className="text-input feature-textarea"
            value={body} maxLength={500} rows={3}
            placeholder="במשפט קצר"
            onChange={(e) => setBody(e.target.value)} />
          <button type="submit" className="primary" disabled={busy || !title.trim()}>
            שליחת בקשה לדיון
          </button>
        </form>

        <div className="feature-list" aria-label="בקשות במשק הבית שלי">
          {props.requests.length === 0 && (
            <p className="feature-empty">עדיין אין בקשות במשק הבית הזה.</p>
          )}
          {props.requests.map((request) => {
            const counts = voteCounts(request)
            const mine = request.votes?.[props.uid]
            const open = openId === request.id
            return (
              <article key={request.id} className="feature-card">
                <div className="feature-card-head">
                  <strong>{request.title}</strong>
                  <span className={'feature-status ' + (request.status || 'discussion')}>
                    {statusLabel(request.status)}
                  </span>
                </div>
                {request.body && <p>{request.body}</p>}
                <div className="feature-meta">
                  ביקש/ה: {request.createdByName || 'חבר/ת משק הבית'}
                </div>
                <div className="feature-votes" role="group"
                  aria-label={`הצבעות על ${request.title || 'הבקשה'}`}>
                  <button type="button" className={'feature-vote' + (mine === 1 ? ' on' : '')}
                    aria-pressed={mine === 1}
                    aria-label={`בעד ${request.title || 'הבקשה'}`}
                    onClick={() => props.onVote(request, 1)}>
                    בעד · {counts.up}
                  </button>
                  <button type="button" className={'feature-vote down' + (mine === -1 ? ' on' : '')}
                    aria-pressed={mine === -1}
                    aria-label={`נגד ${request.title || 'הבקשה'}`}
                    onClick={() => props.onVote(request, -1)}>
                    נגד · {counts.down}
                  </button>
                  <button type="button" className="feature-discuss"
                    aria-expanded={open}
                    aria-label={`${open ? 'סגירת' : 'פתיחת'} דיון על ${request.title || 'הבקשה'}`}
                    onClick={() => setOpenId(open ? null : request.id)}>
                    {open ? 'סגירת דיון' : 'דיון ותגובות'}
                  </button>
                </div>
                {props.isManager && (
                  <div className="feature-decision" role="group"
                    aria-label={`החלטת מנהל על ${request.title || 'הבקשה'}`}>
                    <span>החלטת מנהל:</span>
                    <button type="button" aria-pressed={request.status === 'approved'}
                      onClick={() => props.onDecision(request, 'approved')}>
                      אשר להעברה
                    </button>
                    <button type="button" aria-pressed={request.status === 'rejected'}
                      onClick={() => props.onDecision(request, 'rejected')}>
                      לא לאשר
                    </button>
                    <button type="button"
                      aria-pressed={!request.status || request.status === 'discussion'}
                      onClick={() => props.onDecision(request, 'discussion')}>
                      החזר לדיון
                    </button>
                  </div>
                )}
                {open && (
                  <FeatureComments householdId={props.householdId}
                    requestId={request.id} uid={props.uid} email={props.email}
                    displayName={props.displayName} />
                )}
              </article>
            )
          })}
        </div>
        {props.isManager && (
          <p className="feature-hint">
            אישור רק מסמן שהבקשה מוכנה להעברה. פתיחת כרטיס GitHub נעשית ידנית, לא אוטומטית.
          </p>
        )}
      </div>
    </div>
  )
}

function FeatureComments({ householdId, requestId, uid, email, displayName }: {
  householdId: string
  requestId: string
  uid: string
  email: string
  displayName: string
}) {
  const [comments, setComments] = useState<FeatureComment[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  // Comments are subscribed only under this household and this request.
  useEffect(() => {
    setComments([])
    const col = collection(db, 'households', householdId,
      'featureRequests', requestId, 'comments')
    return onSnapshot(query(col, orderBy('createdAt', 'asc')),
      (snap) => setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() } as FeatureComment))),
      () => setComments([]))
  }, [householdId, requestId])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const clean = cleanFeatureText(text, 500)
    if (!clean || busy) return
    setBusy(true)
    try {
      const col = collection(db, 'households', householdId,
        'featureRequests', requestId, 'comments')
      await setDoc(doc(col), {
        text: clean,
        createdBy: email,
        createdByUid: uid,
        createdByName: displayName,
        createdAt: serverTimestamp(),
      })
      setText('')
    } catch { /* keep the text so it can be retried */ }
    setBusy(false)
  }

  return (
    <div className="feature-comments">
      {comments.length === 0 && <p className="feature-empty">עדיין אין תגובות.</p>}
      {comments.map((comment) => (
        <div key={comment.id} className="feature-comment">
          <strong>{comment.createdByName || 'חבר/ת משק הבית'}</strong>
          <span>{comment.text}</span>
        </div>
      ))}
      <form className="feature-comment-form" onSubmit={submit}>
        <input className="text-input" value={text} maxLength={500}
          aria-label="תגובה לדיון" placeholder="כתבו תגובה"
          onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="primary" disabled={busy || !text.trim()}>
          תגובה
        </button>
      </form>
    </div>
  )
}
