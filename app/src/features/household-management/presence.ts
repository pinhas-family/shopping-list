// Presence for the household-management screen (issue #11).
// Stored on the member doc of that household only:
// households/{hid}/members/{uid}.lastSeenAt. A person updates only
// their own member doc; managers see it in management, nobody sees
// another household's lists because of it.
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { db } from '../../shared/firebase'

export const CONNECTED_WINDOW_MS = 3 * 60 * 1000
export const PRESENCE_HEARTBEAT_MS = 60 * 1000

type TimestampLike = {
  toMillis?: () => number
  seconds?: number
  nanoseconds?: number
}

export function presenceMillis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value
  if (value instanceof Date) return value.getTime()
  if (value && typeof value === 'object') {
    const t = value as TimestampLike
    if (typeof t.toMillis === 'function') {
      const ms = t.toMillis()
      return Number.isFinite(ms) && ms > 0 ? ms : null
    }
    if (typeof t.seconds === 'number') {
      return t.seconds * 1000 + Math.floor((t.nanoseconds || 0) / 1e6)
    }
  }
  return null
}

export function isConnectedNow(value: unknown, now = Date.now()): boolean {
  const ms = presenceMillis(value)
  return ms !== null && now - ms <= CONNECTED_WINDOW_MS && ms - now <= CONNECTED_WINDOW_MS
}

export type PresenceStatus = 'connected' | 'recent' | 'never'

export function presenceStatus(value: unknown, now = Date.now()): PresenceStatus {
  const ms = presenceMillis(value)
  if (ms === null) return 'never'
  return isConnectedNow(ms, now) ? 'connected' : 'recent'
}

export function presenceLabel(value: unknown, now = Date.now()): string {
  const ms = presenceMillis(value)
  if (ms === null) return 'טרם נראה באפליקציה'
  if (presenceStatus(ms, now) === 'connected') return 'מחובר עכשיו'
  const when = new Date(ms).toLocaleString('he-IL', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  })
  return 'נראה לאחרונה: ' + when
}

/** Best-effort heartbeat: never blocks the app if rules/offline reject it. */
export async function recordPresence(householdId: string, uid: string): Promise<void> {
  if (!householdId || !uid) return
  try {
    await updateDoc(doc(db, 'households', householdId, 'members', uid), {
      lastSeenAt: serverTimestamp(),
    })
  } catch { /* presence is cosmetic; retry on next heartbeat */ }
}
