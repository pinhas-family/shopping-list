import { describe, expect, it, vi } from 'vitest'
import { registerAppUpdate } from './app-update'

// Behaviour: a published update must reach an already-open / resumed app
// by itself — no pull-to-refresh, and no reload loop on first install.

function fakeEnvironment({ controller }: { controller: unknown }) {
  const swListeners: Record<string, Array<() => void>> = {}
  const docListeners: Record<string, Array<() => void>> = {}
  const winListeners: Record<string, Array<() => void>> = {}
  const update = vi.fn(async () => undefined)
  const register = vi.fn(async () => ({ update }))
  const reload = vi.fn()
  const intervals: Array<{ handler: () => void; ms: number }> = []
  const doc = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (type: string, fn: () => void) => {
      ;(docListeners[type] ??= []).push(fn)
    },
  }
  registerAppUpdate({
    serviceWorker: {
      controller,
      register,
      addEventListener: (type, fn) => {
        ;(swListeners[type] ??= []).push(fn)
      },
    },
    reload,
    doc,
    win: {
      addEventListener: ((type: string, fn: () => void) => {
        ;(winListeners[type] ??= []).push(fn)
      }) as Window['addEventListener'],
    },
    setIntervalFn: (handler, ms) => {
      intervals.push({ handler, ms })
      return intervals.length
    },
  })
  const fire = (map: Record<string, Array<() => void>>, type: string) =>
    (map[type] ?? []).forEach((fn) => fn())
  return { swListeners, docListeners, winListeners, update, register, reload, intervals, doc, fire }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('automatic app update', () => {
  it('registers bypassing the HTTP cache and checks for an update at once', async () => {
    const env = fakeEnvironment({ controller: {} })
    await flush()
    expect(env.register).toHaveBeenCalledWith('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    })
    expect(env.update).toHaveBeenCalledTimes(1)
  })

  it('reloads once when a new worker replaces the existing one', async () => {
    const env = fakeEnvironment({ controller: {} })
    await flush()
    env.fire(env.swListeners, 'controllerchange')
    env.fire(env.swListeners, 'controllerchange')
    expect(env.reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload on first install, but does on a later update', async () => {
    const env = fakeEnvironment({ controller: null })
    await flush()
    env.fire(env.swListeners, 'controllerchange') // first install claims page
    expect(env.reload).not.toHaveBeenCalled()
    env.fire(env.swListeners, 'controllerchange') // real update later
    expect(env.reload).toHaveBeenCalledTimes(1)
  })

  it('checks again when the app returns to the foreground', async () => {
    const env = fakeEnvironment({ controller: {} })
    await flush()
    env.update.mockClear()

    env.doc.visibilityState = 'hidden'
    env.fire(env.docListeners, 'visibilitychange')
    expect(env.update).not.toHaveBeenCalled()

    env.doc.visibilityState = 'visible'
    env.fire(env.docListeners, 'visibilitychange')
    env.fire(env.winListeners, 'focus')
    env.fire(env.winListeners, 'online')
    expect(env.update).toHaveBeenCalledTimes(3)
  })

  it('checks periodically while the app stays open', async () => {
    const env = fakeEnvironment({ controller: {} })
    await flush()
    env.update.mockClear()
    expect(env.intervals).toHaveLength(1)
    env.intervals[0].handler()
    expect(env.update).toHaveBeenCalledTimes(1)
  })

  it('stays quiet when registration fails (offline)', async () => {
    const reload = vi.fn()
    expect(() =>
      registerAppUpdate({
        serviceWorker: {
          controller: null,
          register: async () => {
            throw new Error('offline')
          },
          addEventListener: () => undefined,
        },
        reload,
        doc: { visibilityState: 'visible', addEventListener: () => undefined },
        win: { addEventListener: (() => undefined) as Window['addEventListener'] },
        setIntervalFn: () => 0,
      }),
    ).not.toThrow()
    await flush()
    expect(reload).not.toHaveBeenCalled()
  })
})
