// Automatic app updates.
//
// The generated registerSW.js only registered the service worker. When a
// new version was published, the new worker installed and claimed the page,
// but the already-open page kept running the old JS in memory — reopening
// the installed app resumed that page, so the family kept seeing the old
// UI until a manual pull-to-refresh.
//
// Fix: register ourselves, bypass the HTTP cache for the worker script,
// check for an update whenever the app comes back to the foreground (and
// periodically while open), and reload once when a NEW worker takes over
// from an existing one. The first install must not reload.

export interface AppUpdateRegistration {
  update: () => Promise<unknown>
}

export interface AppUpdateServiceWorker {
  controller: unknown
  register: (
    scriptURL: string,
    options?: { scope?: string; updateViaCache?: string },
  ) => Promise<AppUpdateRegistration>
  addEventListener: (type: string, listener: () => void) => void
}

export interface AppUpdateDeps {
  serviceWorker?: AppUpdateServiceWorker
  reload?: () => void
  doc?: {
    visibilityState: string
    addEventListener: (type: string, listener: () => void) => void
  }
  win?: { addEventListener: (type: string, listener: () => void) => void }
  setIntervalFn?: (handler: () => void, ms: number) => unknown
}

const UPDATE_CHECK_MS = 5 * 60 * 1000

export function registerAppUpdate(deps: AppUpdateDeps = {}): void {
  const serviceWorker =
    deps.serviceWorker ??
    (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? (navigator.serviceWorker as unknown as AppUpdateServiceWorker)
      : undefined)
  if (!serviceWorker) return

  const reload = deps.reload ?? (() => window.location.reload())
  const doc = deps.doc ?? document
  const win = deps.win ?? window
  const setIntervalFn =
    deps.setIntervalFn ?? ((handler, ms) => window.setInterval(handler, ms))

  // Only an update replacing an existing worker reloads the page; the
  // first install claiming the page must not.
  let hadController = Boolean(serviceWorker.controller)
  let reloading = false
  serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true
      return
    }
    if (reloading) return
    reloading = true
    reload()
  })

  let registration: AppUpdateRegistration | undefined
  const checkForUpdate = () => {
    // Offline or a transient failure: stay quiet, next foreground retries.
    registration?.update().catch(() => undefined)
  }

  serviceWorker
    .register('/sw.js', { scope: '/', updateViaCache: 'none' })
    .then((reg) => {
      registration = reg
      checkForUpdate()
    })
    .catch(() => undefined)

  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'visible') checkForUpdate()
  })
  win.addEventListener('focus', checkForUpdate)
  win.addEventListener('online', checkForUpdate)
  setIntervalFn(checkForUpdate, UPDATE_CHECK_MS)
}
