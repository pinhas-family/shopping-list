// Firestore does not deliver metadata-only changes (pending -> synced)
// unless asked. Without this the sync badge can stay stuck online.
export const SYNC_SNAPSHOT_OPTIONS = { includeMetadataChanges: true }

export interface PendingSnapshot {
  metadata?: { hasPendingWrites?: boolean }
}

// Tracks pending writes per listener source. The indicator derives from
// writes still awaiting server acknowledgement and clears only when every
// source has acknowledged.
export function notePendingWrite(
  sources: Record<string, boolean>,
  source: string,
  snap: PendingSnapshot,
): { pending: boolean; justSynced: boolean } {
  const was = Object.values(sources).some(Boolean)
  sources[source] = Boolean(snap.metadata?.hasPendingWrites)
  const pending = Object.values(sources).some(Boolean)
  return { pending, justSynced: was && !pending }
}
