// Deferred startup work (issue #53): purchases, feature requests and
// cloud learning are not needed for the first list paint, so their
// listeners start when the browser is idle instead of competing with
// the lists/items listeners. The timeout bounds the wait so history
// and suggestions still arrive promptly on a busy phone.
export function scheduleDeferred(fn: () => void): () => void {
  const w = window as unknown as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
    cancelIdleCallback?: (id: number) => void
  }
  if (typeof w.requestIdleCallback === 'function') {
    const id = w.requestIdleCallback(fn, { timeout: 500 })
    return () => { try { w.cancelIdleCallback?.(id) } catch { /* ignore */ } }
  }
  const id = setTimeout(fn, 0)
  return () => clearTimeout(id)
}
